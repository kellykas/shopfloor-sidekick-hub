import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney, isLowStock, productsQuery, recentSalesQuery, salesQuery } from "@/lib/store";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Overview — Counter" }] }),
  component: Dashboard,
});

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="mt-2 font-mono text-3xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// Revenue for each of the last 7 days, oldest first.
function last7Days(sales: { created_at: string; total: number | string }[]) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return { label: d.toLocaleDateString(undefined, { weekday: "short" }), key: d.toDateString(), total: 0 };
  });
  for (const s of sales) {
    const day = days.find((d) => d.key === new Date(s.created_at).toDateString());
    if (day) day.total += Number(s.total);
  }
  return days;
}

function Dashboard() {
  const products = useQuery(productsQuery).data ?? [];
  const sales = useQuery(salesQuery).data ?? [];
  const weekSales = useQuery(recentSalesQuery).data ?? [];
  const staffCount = useQuery({
    queryKey: ["staff_accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("manage-staff", { body: { action: "list" } });
      if (error || data?.error) return null;
      return (data.accounts as { role: string }[]).filter((a) => a.role === "staff").length;
    },
  }).data;
  const today = new Date().toDateString();
  const todays = sales.filter((s) => new Date(s.created_at).toDateString() === today);
  const revenue = todays.reduce((a, s) => a + Number(s.total), 0);
  const low = products.filter(isLowStock);
  const stockValue = products.reduce((a, p) => a + Number(p.cost) * p.stock, 0);
  const week = last7Days(sales);
  const weekMax = Math.max(1, ...week.map((d) => d.total));
  const topProducts = Object.values(
    weekSales.flatMap((s) => s.sale_items ?? []).reduce<Record<string, { name: string; qty: number }>>((acc, it) => {
      const key = it.product_id ?? it.product_name ?? "";
      acc[key] = acc[key] ?? { name: it.product_name ?? "Unknown", qty: 0 };
      acc[key].qty += Number(it.quantity ?? 0);
      return acc;
    }, {}),
  ).sort((a, b) => b.qty - a.qty).slice(0, 5);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Today at the shop</h1>
          <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
        </div>
        <Button asChild size="lg"><Link to="/checkout">New sale</Link></Button>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Revenue today" value={formatMoney(revenue)} />
        <Stat label="Sales today" value={String(todays.length)} />
        <Stat label="Products" value={String(products.length)} />
        <Stat label="Stock value" value={formatMoney(stockValue)} hint="At cost price" />
        {staffCount !== null && staffCount !== undefined && <Stat label="Staff accounts" value={String(staffCount)} />}
      </div>
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">Sales, last 7 days</h2>
          <div className="mt-4 flex h-48 items-end gap-2">
            {week.map((d) => (
              <div key={d.key} className="flex h-full flex-1 flex-col justify-end gap-1">
                <span className="truncate text-center font-mono text-[10px] text-muted-foreground">{d.total > 0 ? formatMoney(d.total) : ""}</span>
                <div className="w-full rounded-t bg-primary" style={{ height: `${(d.total / weekMax) * 100}%`, minHeight: d.total > 0 ? "4px" : "0" }} />
                <span className="text-center text-xs text-muted-foreground">{d.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">Top products</h2>
          {topProducts.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No sales yet.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {topProducts.map((p) => (
                <li key={p.name} className="flex justify-between py-2 text-sm">
                  <span className="truncate">{p.name}</span>
                  <span className="font-mono">{p.qty} sold</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">Running low</h2>
          {low.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Everything is well stocked.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {low.map((p) => (
                <li key={p.id} className="flex justify-between py-2 text-sm">
                  <span className="truncate">{p.name}</span>
                  <span className="font-mono text-destructive">{p.stock} left</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">Latest sales</h2>
          {sales.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No sales yet.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {sales.slice(0, 6).map((s) => (
                <li key={s.id} className="flex justify-between py-2 text-sm">
                  <span className="text-muted-foreground">{new Date(s.created_at).toLocaleString()} · {s.payment_method}</span>
                  <span className="font-mono">{formatMoney(Number(s.total))}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
