import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { locale } from "@/lib/i18n";

export type Product = Database["public"]["Tables"]["products"]["Row"];
export type CartLine = { product: Product; quantity: number };

// French shows euros. English shows US dollars.
export const formatMoney = (n: number) =>
  new Intl.NumberFormat(locale, { style: "currency", currency: locale === "fr-FR" ? "EUR" : "USD" }).format(n);

type ExchangeRateClient = {
  from: (table: "exchange_rates") => {
    select: (cols: string) => {
      order: (col: string, opts: { ascending: boolean }) => {
        limit: (n: number) => Promise<{ data: { fc_per_usd: number; created_at: string }[] | null; error: Error | null }>;
      };
    };
  };
};

// Latest USD to FC rate. Staff can read it. Only admins can insert a new row (enforced in the database).
export const exchangeRateQuery = queryOptions({
  queryKey: ["exchange_rate"],
  queryFn: async () => {
    // The generated types do not list this table yet, so the result is typed here.
    const { data, error } = await (supabase as unknown as ExchangeRateClient)
      .from("exchange_rates")
      .select("fc_per_usd, created_at")
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    return data?.[0] ?? null;
  },
});

// FC amount for a USD amount, or null when no rate is set.
export const formatFc = (usd: number, fcPerUsd: number | null | undefined) =>
  fcPerUsd ? `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(usd * fcPerUsd)} FC` : null;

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
// Reads only the columns the Overview page uses, to keep the reply small.
export const recentSalesQuery = queryOptions({
  queryKey: ["sales", "last7"],
  queryFn: async () => {
    const start = new Date();
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    const { data, error } = await supabase
      .from("sales")
      .select("created_at, total, sale_items(product_id, product_name, quantity)")
      .gte("created_at", start.toISOString())
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

// Totals of today's sales only. No items, so this stays light.
export const todaySalesQuery = queryOptions({
  queryKey: ["sales", "today"],
  queryFn: async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const { data, error } = await supabase.from("sales").select("total").gte("created_at", start.toISOString());
    if (error) throw error;
    return data;
  },
});

// The newest sales for the Overview list. No items.
export const latestSalesQuery = queryOptions({
  queryKey: ["sales", "latest"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("sales")
      .select("id, created_at, total, payment_method")
      .order("created_at", { ascending: false })
      .limit(6);
    if (error) throw error;
    return data;
  },
});

// Sales history for the Sales page. It has a limit, because a long list is slow to draw on a phone.
export const salesQuery = queryOptions({
  queryKey: ["sales"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("sales")
      .select("*, sale_items(*)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data;
  },
});
