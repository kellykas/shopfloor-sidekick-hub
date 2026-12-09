import { describe, expect, it } from "vitest";
import { cartTotal, isLowStock, type Product } from "@/lib/store";

const p = (price: number): Product => ({
  id: "1", name: "x", sku: null, category: "General", price, cost: 0, stock: 10,
  low_stock_threshold: 5, created_at: "",
});

describe("store rules", () => {
  it("cart total is price times quantity summed", () => {
    expect(cartTotal([{ product: p(2.5), quantity: 2 }, { product: p(10), quantity: 1 }])).toBe(15);
  });
  it("stock at or below the alert level is low", () => {
    expect(isLowStock({ stock: 5, low_stock_threshold: 5 })).toBe(true);
    expect(isLowStock({ stock: 6, low_stock_threshold: 5 })).toBe(false);
  });
});
