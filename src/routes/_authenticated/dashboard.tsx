import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { exchangeRateQuery, formatFc, formatMoney, isLowStock, latestSalesQuery, productsQuery, recentSalesQuery, todaySalesQuery } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { locale, t } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Overview — Counter" }] }),
  component: Dashboard,
});

function Stat({ label, value, fc, hint }: { label: string; value: string; fc?: string | null; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-5">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="mt-2 break-words font-mono text-xl font-semibold xl:text-2xl 2xl:text-3xl">{value}</p>
      {fc && <p className="font-mono text-xs text-muted-foreground">{fc}</p>}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// Revenue for each of the last 7 days, oldest first.
function last7Days(sales: { created_at: string; total: number | string }[]) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return { label: d.toLocaleDateString(locale, { weekday: "short" }), key: d.toDateString(), total: 0 };
  });
  for (const s of sales) {
    const day = days.find((d) => d.key === new Date(s.created_at).toDateString());
    if (day) day.total += Number(s.total);
  }
  return days;
}

function Dashboard() {
  const products = useQuery(productsQuery).data ?? [];
  const rateRow = useQuery(exchangeRateQuery).data;
  const fcRate = rateRow ? Number(rateRow.fc_per_usd) : null;
  const todays = useQuery(todaySalesQuery).data ?? [];
  const latest = useQuery(latestSalesQuery).data ?? [];
  const weekSales = useQuery(recentSalesQuery).data ?? [];
  const revenue = todays.reduce((a, s) => a + Number(s.total), 0);
  const low = products.filter(isLowStock);
  const stockValue = products.reduce((a, p) => a + Number(p.cost) * p.stock, 0);
  const week = last7Days(weekSales);
  const weekMax = Math.max(1, ...week.map((d) => d.total));
  const topProducts = Object.values(
    weekSales.flatMap((s) => s.sale_items ?? []).reduce<Record<string, { name: string; qty: number }>>((acc, it) => {
      const key = it.product_id ?? it.product_name ?? "";
      acc[key] = acc[key] ?? { name: it.product_name ?? t.unknown, qty: 0 };
      acc[key].qty += Number(it.quantity ?? 0);
      return acc;
    }, {}),
  ).sort((a, b) => b.qty - a.qty).slice(0, 5);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t.todayAtShop}</h1>
          <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" })}</p>
        </div>
        <Button asChild size="lg"><Link to="/checkout">{t.newSale}</Link></Button>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t.revenueToday} value={formatMoney(revenue)} fc={formatFc(revenue, fcRate)} />
        <Stat label={t.salesToday} value={String(todays.length)} />
        <Stat label={t.products} value={String(products.length)} />
        <Stat label={t.stockValue} value={formatMoney(stockValue)} fc={formatFc(stockValue, fcRate)} hint={t.atCostPrice} />
      </div>
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">{t.salesLast7}</h2>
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
          <h2 className="font-semibold">{t.topProducts}</h2>
          {topProducts.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t.noSalesYet}</p>
          ) : (
            <ul className="mt-3 divide-y">
              {topProducts.map((p) => (
                <li key={p.name} className="flex justify-between py-2 text-sm">
                  <span className="truncate">{p.name}</span>
                  <span className="font-mono">{t.sold(p.qty)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">{t.runningLow}</h2>
          {low.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t.wellStocked}</p>
          ) : (
            <ul className="mt-3 divide-y">
              {low.map((p) => (
                <li key={p.id} className="flex justify-between py-2 text-sm">
                  <span className="truncate">{p.name}</span>
                  <span className="font-mono text-destructive">{t.left(p.stock)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">{t.latestSales}</h2>
          {latest.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t.noSalesYet}</p>
          ) : (
            <ul className="mt-3 divide-y">
              {latest.map((s) => (
                <li key={s.id} className="flex justify-between py-2 text-sm">
                  <span className="text-muted-foreground">{new Date(s.created_at).toLocaleString(locale)} · {s.payment_method}</span>
                  <span className="text-right"><span className="block font-mono">{formatMoney(Number(s.total))}</span>{formatFc(Number(s.total), fcRate) && <span className="block font-mono text-xs text-muted-foreground">{formatFc(Number(s.total), fcRate)}</span>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
