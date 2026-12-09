import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney, isLowStock, productsQuery, type Product } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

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
      if (!row.name) throw new Error("Name is required");
      const res = editing && editing !== "new"
        ? await supabase.from("products").update(row).eq("id", editing.id)
        : await supabase.from("products").insert(row);
      if (res.error) throw res.error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["products"] }); setEditing(null); toast.success("Product saved"); },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("products").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["products"] }); setEditing(null); toast.success("Product removed"); },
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
        <h1 className="text-3xl font-bold tracking-tight">Inventory</h1>
        <div className="flex gap-2">
          <Input placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Button onClick={() => open("new")}>Add product</Button>
        </div>
      </header>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left font-mono text-xs uppercase tracking-wider text-muted-foreground">
            <tr><th className="p-3">Product</th><th className="p-3">Category</th><th className="p-3 text-right">Price</th><th className="p-3 text-right">Cost</th><th className="p-3 text-right">Stock</th></tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((p) => (
              <tr key={p.id} onClick={() => open(p)} className="cursor-pointer hover:bg-muted/50">
                <td className="p-3"><p className="font-medium">{p.name}</p>{p.sku && <p className="font-mono text-xs text-muted-foreground">{p.sku}</p>}</td>
                <td className="p-3">{p.category}</td>
                <td className="p-3 text-right font-mono">{formatMoney(Number(p.price))}</td>
                <td className="p-3 text-right font-mono text-muted-foreground">{formatMoney(Number(p.cost))}</td>
                <td className="p-3 text-right font-mono">{isLowStock(p) ? <Badge variant="destructive">{p.stock}</Badge> : p.stock}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No products yet. Add your first one.</td></tr>}
          </tbody>
        </table>
      </div>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === "new" ? "Add product" : "Edit product"}</DialogTitle></DialogHeader>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="col-span-2">{field("name", "Name")}</div>
            {field("sku", "SKU / barcode")}{field("category", "Category")}
            {field("price", "Selling price", "number")}{field("cost", "Cost price", "number")}
            {field("stock", "In stock", "number")}{field("low_stock_threshold", "Alert when at or below", "number")}
            <div className="col-span-2 flex justify-between pt-2">
              {editing && editing !== "new" ? (
                <Button type="button" variant="ghost" className="text-destructive" onClick={() => remove.mutate(editing.id)}>Delete</Button>
              ) : <span />}
              <Button type="submit" disabled={save.isPending}>Save</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
