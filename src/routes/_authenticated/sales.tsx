import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { formatMoney, salesQuery } from "@/lib/store";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({ meta: [{ title: "Sales — Counter" }] }),
  component: Sales,
});

function Sales() {
  const sales = useQuery(salesQuery).data ?? [];
  const total = sales.reduce((a, s) => a + Number(s.total), 0);
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Sales history</h1>
        <p className="font-mono text-sm text-muted-foreground">{sales.length} sales · {formatMoney(total)}</p>
      </header>
      <div className="space-y-3">
        {sales.map((s) => (
          <details key={s.id} className="rounded-lg border bg-card p-4">
            <summary className="flex cursor-pointer justify-between gap-4 text-sm">
              <span>{new Date(s.created_at).toLocaleString()} <span className="ml-2 capitalize text-muted-foreground">{s.payment_method}</span></span>
              <span className="font-mono font-semibold">{formatMoney(Number(s.total))}</span>
            </summary>
            <ul className="mt-3 space-y-1 border-t pt-3 text-sm">
              {s.sale_items.map((i) => (
                <li key={i.id} className="flex justify-between text-muted-foreground">
                  <span>{i.quantity} × {i.product_name}</span><span className="font-mono">{formatMoney(Number(i.unit_price) * i.quantity)}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
        {sales.length === 0 && <p className="text-sm text-muted-foreground">No sales recorded yet.</p>}
      </div>
    </div>
  );
}
