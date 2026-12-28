import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { exchangeRateQuery, formatFc, formatMoney, salesQuery } from "@/lib/store";
import { locale, t } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({ meta: [{ title: "Sales — Counter" }] }),
  component: Sales,
});

// Local calendar day as YYYY-MM-DD.
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");
const todayKey = () => new Date().toLocaleDateString("en-CA");

function Sales() {
  const sales = useQuery(salesQuery).data ?? [];
  const rateRow = useQuery(exchangeRateQuery).data;
  const fcRate = rateRow ? Number(rateRow.fc_per_usd) : null;
  const me = useQuery({
    queryKey: ["current_user_id"],
    // Reads the saved session, not the network.
    queryFn: async () => (await supabase.auth.getSession()).data.session?.user.id ?? null,
    staleTime: Infinity,
  }).data;
  const names = useQuery({
    queryKey: ["staff_names"],
    // Names and pictures change rarely, so keep them for a while.
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("manage-staff", { body: { action: "names" } });
      if (error || data?.error) return new Map<string, { name: string; avatarUrl: string }>();
      return new Map((data.names as { id: string; name: string; avatarUrl: string }[]).map((n) => [n.id, { name: n.name, avatarUrl: n.avatarUrl }]));
    },
  }).data;
  const [day, setDay] = useState(todayKey());
  const total = sales.reduce((a, s) => a + Number(s.total), 0);

  const daySales = sales.filter((s) => dayKey(s.created_at) === day);
  const dayTotal = daySales.reduce((a, s) => a + Number(s.total), 0);
  const byStaff = new Map<string, typeof sales>();
  for (const s of daySales) {
    const k = s.created_by ?? "unknown";
    byStaff.set(k, [...(byStaff.get(k) ?? []), s]);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">{t.salesHistory}</h1>
        <p className="font-mono text-sm text-muted-foreground">{t.salesSummary(sales.length, formatMoney(total))}{formatFc(total, fcRate) && ` · ${formatFc(total, fcRate)}`}</p>
      </header>

      <section className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">{t.dailyReport}</h2>
            <p className="text-sm text-muted-foreground">{t.dailyReportHint}</p>
          </div>
          <Input type="date" className="w-auto" value={day} onChange={(e) => setDay(e.target.value)} />
        </header>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border bg-card p-5">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{t.revenue}</p>
            <p className="mt-2 font-mono text-3xl font-semibold">{formatMoney(dayTotal)}</p>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{t.sales}</p>
            <p className="mt-2 font-mono text-3xl font-semibold">{daySales.length}</p>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{t.staffCount}</p>
            <p className="mt-2 font-mono text-3xl font-semibold">{byStaff.size}</p>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {[...byStaff.entries()].map(([staffId, list]) => {
            const staffTotal = list.reduce((a, s) => a + Number(s.total), 0);
            const items = new Map<string, number>();
            for (const s of list) {
              for (const i of s.sale_items) items.set(i.product_name, (items.get(i.product_name) ?? 0) + i.quantity);
            }
            return (
              <div key={staffId} className="rounded-lg border bg-card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Avatar>
                      {names?.get(staffId)?.avatarUrl && <AvatarImage src={names.get(staffId)!.avatarUrl} alt="" />}
                      <AvatarFallback>{(names?.get(staffId)?.name || "?").slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{staffId === me ? t.you : t.staffCount}</p>
                      <p className="mt-1 font-semibold">{names?.get(staffId)?.name || staffId.slice(0, 8)}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-2xl font-semibold">{formatMoney(staffTotal)}</p>
                    {formatFc(staffTotal, fcRate) && <p className="font-mono text-xs text-muted-foreground">{formatFc(staffTotal, fcRate)}</p>}
                    <p className="text-xs text-muted-foreground">{t.salesCount(list.length)}</p>
                  </div>
                </div>
                <ul className="mt-3 divide-y text-sm">
                  {[...items.entries()].map(([name, qty]) => (
                    <li key={name} className="flex justify-between py-2"><span className="truncate">{name}</span><span className="font-mono text-muted-foreground">{qty}</span></li>
                  ))}
                </ul>
              </div>
            );
          })}
          {byStaff.size === 0 && <div className="rounded-lg border bg-card p-5 text-sm text-muted-foreground lg:col-span-2">{t.noSalesOnDay}</div>}
        </div>
      </section>

      <div className="space-y-3">
        {sales.map((s) => (
          <details key={s.id} className="rounded-lg border bg-card p-4">
            <summary className="flex cursor-pointer justify-between gap-4 text-sm">
              <span>{new Date(s.created_at).toLocaleString(locale)} <span className="ml-2 capitalize text-muted-foreground">{s.payment_method}</span></span>
              <span className="text-right"><span className="block font-mono font-semibold">{formatMoney(Number(s.total))}</span>{formatFc(Number(s.total), fcRate) && <span className="block font-mono text-xs text-muted-foreground">{formatFc(Number(s.total), fcRate)}</span>}</span>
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
        {sales.length === 0 && <p className="text-sm text-muted-foreground">{t.noSalesRecorded}</p>}
      </div>
    </div>
  );
}
