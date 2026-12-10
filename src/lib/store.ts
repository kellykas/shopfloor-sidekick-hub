import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { locale } from "@/lib/i18n";

export type Product = Database["public"]["Tables"]["products"]["Row"];
export type CartLine = { product: Product; quantity: number };

export const formatMoney = (n: number) =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(n);

export const cartTotal = (lines: CartLine[]) =>
  lines.reduce((sum, l) => sum + Number(l.product.price) * l.quantity, 0);

export const isLowStock = (p: Pick<Product, "stock" | "low_stock_threshold">) =>
  p.stock <= p.low_stock_threshold;

export const productsQuery = queryOptions({
  queryKey: ["products"],
  queryFn: async () => {
    const { data, error } = await supabase.from("products").select("*").order("name");
    if (error) throw error;
    return data;
  },
});

// Sales from the start of the day 6 days ago, so the last 7 days are complete.
export const recentSalesQuery = queryOptions({
  queryKey: ["sales", "last7"],
  queryFn: async () => {
    const start = new Date();
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    const { data, error } = await supabase
      .from("sales")
      .select("*, sale_items(*)")
      .gte("created_at", start.toISOString())
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

export const salesQuery = queryOptions({
  queryKey: ["sales"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("sales")
      .select("*, sale_items(*)")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    return data;
  },
});
