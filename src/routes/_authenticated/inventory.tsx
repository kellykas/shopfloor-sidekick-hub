import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { exchangeRateQuery, formatFc, formatMoney, isLowStock, productsQuery, type Product } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/inventory")({
  head: () => ({ meta: [{ title: "Inventory — Counter" }] }),
  validateSearch: (s: Record<string, unknown>) => ({ q: typeof s["q"] === "string" ? s["q"] : "" }),
  component: Inventory,
});

type Form = { name: string; sku: string; category: string; price: string; cost: string; stock: string; low_stock_threshold: string };
const empty: Form = { name: "", sku: "", category: "General", price: "", cost: "", stock: "0", low_stock_threshold: "5" };

function Inventory() {
  const qc = useQueryClient();
  const products = useQuery(productsQuery).data ?? [];
  const rateRow = useQuery(exchangeRateQuery).data;
  const fcRate = rateRow ? Number(rateRow.fc_per_usd) : null;
  const { q: initialQ } = Route.useSearch();
  const [q, setQ] = useState(initialQ);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [form, setForm] = useState<Form>(empty);

  const save = useMutation({
    mutationFn: async () => {
      const row = {
        name: form.name.trim(), sku: form.sku.trim() || null, category: form.category.trim() || "General",
        price: Number(form.price) || 0, cost: Number(form.cost) || 0,
        stock: Math.max(0, Math.trunc(Number(form.stock) || 0)),
        low_stock_threshold: Math.max(0, Math.trunc(Number(form.low_stock_threshold) || 0)),
      };
      if (!row.name) throw new Error(t.nameRequired);
      const res = editing && editing !== "new"
        ? await supabase.from("products").update(row).eq("id", editing.id)
        : await supabase.from("products").insert(row);
      if (res.error) throw res.error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["products"] }); setEditing(null); toast.success(t.productSaved); },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("products").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["products"] }); setEditing(null); toast.success(t.productRemoved); },
    onError: (e) => toast.error(e.message),
  });

  function open(p: Product | "new") {
    setEditing(p);
    setForm(p === "new" ? empty : {
      name: p.name, sku: p.sku ?? "", category: p.category, price: String(p.price), cost: String(p.cost),
      stock: String(p.stock), low_stock_threshold: String(p.low_stock_threshold),
    });
  }

  const shown = products.filter((p) => `${p.name} ${p.sku ?? ""} ${p.category}`.toLowerCase().includes(q.toLowerCase()));
  const field = (k: keyof Form, label: string, type = "text") => (
    <div className="space-y-1">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} type={type} step="any" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
    </div>
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">{t.inventoryTitle}</h1>
        <div className="flex gap-2">
          <Input placeholder={t.searchProducts} value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Button onClick={() => open("new")}>{t.addProduct}</Button>
        </div>
      </header>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left font-mono text-xs uppercase tracking-wider text-muted-foreground">
            <tr><th className="p-3">{t.colProduct}</th><th className="p-3">{t.colCategory}</th><th className="p-3 text-right">{t.colPrice}</th><th className="p-3 text-right">{t.colCost}</th><th className="p-3 text-right">{t.colStock}</th></tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((p) => (
              <tr key={p.id} onClick={() => open(p)} className="cursor-pointer hover:bg-muted/50">
                <td className="p-3"><p className="font-medium">{p.name}</p>{p.sku && <p className="font-mono text-xs text-muted-foreground">{p.sku}</p>}</td>
                <td className="p-3">{p.category}</td>
                <td className="p-3 text-right font-mono">{formatMoney(Number(p.price))}{fcRate && <span className="block text-xs text-muted-foreground">{formatFc(Number(p.price), fcRate)}</span>}</td>
                <td className="p-3 text-right font-mono text-muted-foreground">{formatMoney(Number(p.cost))}</td>
                <td className="p-3 text-right font-mono">{isLowStock(p) ? <Badge variant="destructive">{p.stock}</Badge> : p.stock}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">{t.noProductsYet}</td></tr>}
          </tbody>
        </table>
      </div>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === "new" ? t.addProductTitle : t.editProductTitle}</DialogTitle></DialogHeader>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="col-span-2">{field("name", t.fieldName)}</div>
            {field("sku", t.fieldSku)}{field("category", t.fieldCategory)}
            {field("price", t.fieldPrice, "number")}{field("cost", t.fieldCost, "number")}
            {field("stock", t.fieldStock, "number")}{field("low_stock_threshold", t.fieldAlert, "number")}
            <div className="col-span-2 flex justify-between pt-2">
              {editing && editing !== "new" ? (
                <Button type="button" variant="ghost" className="text-destructive" onClick={() => remove.mutate(editing.id)}>{t.deleteBtn}</Button>
              ) : <span />}
              <Button type="submit" disabled={save.isPending}>{t.save}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
