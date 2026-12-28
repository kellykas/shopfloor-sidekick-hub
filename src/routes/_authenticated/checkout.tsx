import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Minus, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cartTotal, exchangeRateQuery, formatFc, formatMoney, productsQuery, type CartLine, type Product } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/checkout")({
  head: () => ({ meta: [{ title: "Checkout — Counter" }] }),
  component: Checkout,
});

const methods = ["cash", "card", "mobile money"] as const;

function Checkout() {
  const qc = useQueryClient();
  const products = useQuery(productsQuery).data ?? [];
  const rateRow = useQuery(exchangeRateQuery).data;
  const fcRate = rateRow ? Number(rateRow.fc_per_usd) : null;
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState<string>("cash");

  function add(p: Product, delta = 1) {
    setCart((c) => {
      const line = c.find((l) => l.product.id === p.id);
      const next = (line?.quantity ?? 0) + delta;
      if (next > p.stock) { toast.error(t.onlyInStock(p.stock, p.name)); return c; }
      if (next <= 0) return c.filter((l) => l.product.id !== p.id);
      return line ? c.map((l) => (l.product.id === p.id ? { ...l, quantity: next } : l)) : [...c, { product: p, quantity: next }];
    });
  }

  const pay = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("record_sale", {
        _items: cart.map((l) => ({ product_id: l.product.id, quantity: l.quantity })),
        _payment_method: method,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t.saleRecorded(formatMoney(cartTotal(cart))));
      setCart([]);
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["sales"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const shown = products.filter((p) => `${p.name} ${p.sku ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const total = cartTotal(cart);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="space-y-4">
        <h1 className="text-3xl font-bold tracking-tight">{t.checkout}</h1>
        <Input autoFocus placeholder={t.searchOrScan} value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { const first = shown[0]; if (e.key === "Enter" && first) { add(first); setQ(""); } }} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {shown.map((p) => (
            <button key={p.id} disabled={p.stock === 0} onClick={() => add(p)}
              className="rounded-lg border bg-card p-4 text-left transition hover:border-primary disabled:opacity-40">
              <p className="line-clamp-2 font-medium">{p.name}</p>
              <p className="mt-2 font-mono text-lg">{formatMoney(Number(p.price))}</p>
              {formatFc(Number(p.price), fcRate) && <p className="font-mono text-xs text-muted-foreground">{formatFc(Number(p.price), fcRate)}</p>}
              <p className="font-mono text-xs text-muted-foreground">{t.inStockCount(p.stock)}</p>
            </button>
          ))}
          {products.length === 0 && <p className="col-span-full text-sm text-muted-foreground">{t.addProductsFirst}</p>}
          {products.length > 0 && shown.length === 0 && <p className="col-span-full text-sm text-muted-foreground">{t.noProductMatch(q)}</p>}
        </div>
      </section>
      <aside className="h-fit rounded-lg border bg-card p-5 lg:sticky lg:top-8">
        <h2 className="font-semibold">{t.currentSale}</h2>
        {cart.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">{t.tapToAdd}</p> : (
          <ul className="mt-3 divide-y">
            {cart.map((l) => (
              <li key={l.product.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2 text-sm">
                <div className="min-w-0"><p className="truncate">{l.product.name}</p><p className="font-mono text-xs text-muted-foreground">{formatMoney(Number(l.product.price) * l.quantity)}</p></div>
                <div className="flex items-center gap-1">
                  <Button size="icon" variant="outline" className="size-7" aria-label={t.less} onClick={() => add(l.product, -1)}><Minus /></Button>
                  <span className="w-6 text-center font-mono">{l.quantity}</span>
                  <Button size="icon" variant="outline" className="size-7" aria-label={t.more} onClick={() => add(l.product)}><Plus /></Button>
                  <Button size="icon" variant="ghost" className="size-7" aria-label={t.remove} onClick={() => add(l.product, -l.quantity)}><X /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex gap-1 rounded-md bg-muted p-1">
          {methods.map((m) => (
            <button key={m} onClick={() => setMethod(m)} className={`flex-1 rounded px-2 py-1 text-xs capitalize ${method === m ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`}>{t.methods[m]}</button>
          ))}
        </div>
        <div className="mt-4 flex items-baseline justify-between border-t pt-4">
          <span className="text-sm text-muted-foreground">{t.total}</span>
          <span className="text-right"><span className="block font-mono text-3xl font-semibold">{formatMoney(total)}</span>{formatFc(total, fcRate) && <span className="block font-mono text-sm text-muted-foreground">{formatFc(total, fcRate)}</span>}</span>
        </div>
        <Button size="lg" className="mt-4 w-full" disabled={cart.length === 0 || pay.isPending} onClick={() => pay.mutate()}>{t.completeSale}</Button>
      </aside>
    </div>
  );
}
