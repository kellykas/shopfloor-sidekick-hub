import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { Users, LayoutDashboard, Package, ShoppingCart, Receipt, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { currentLang, setLang, t } from "@/lib/i18n";
import { clearGate, loadGate } from "@/lib/session";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  // The check is cached, so a page change does not wait for three server calls.
  beforeLoad: async () => {
    const gate = await loadGate();
    if (!gate.user) throw redirect({ to: "/auth" });
    return { user: gate.user, isStaff: gate.isStaff, isAdmin: gate.isAdmin };
  },
  component: Layout,
});

const nav = [
  { to: "/dashboard", label: t.overview, icon: LayoutDashboard },
  { to: "/checkout", label: t.checkout, icon: ShoppingCart },
  { to: "/inventory", label: t.inventory, icon: Package },
  { to: "/sales", label: t.sales, icon: Receipt },
] as const;

function Layout() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const { queryClient, user, isStaff, isAdmin } = useRouteContext({ from: "/_authenticated" });
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    clearGate();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }
  if (!isStaff) {
    return (
      <main className="grid min-h-screen place-items-center bg-sidebar px-4">
        <div className="max-w-sm rounded-lg bg-card p-8 text-center">
          <h1 className="text-2xl font-bold">{t.waitingTitle}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t.waitingText.split("{email}")[0]}{user.email}{t.waitingText.split("{email}")[1]}
          </p>
          <button onClick={signOut} className="mt-6 text-sm font-medium text-primary underline">{t.signOut}</button>
        </div>
      </main>
    );
  }
  const links = isAdmin ? [...nav, { to: "/staff", label: t.staff, icon: Users } as const] : nav;
  return (
    <div className="min-h-screen md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="flex flex-col bg-sidebar text-sidebar-foreground md:min-h-screen">
        <div className="px-5 py-5">
          <p className="text-2xl font-bold tracking-tight">Counter</p>
          <p className="truncate font-mono text-[11px] text-sidebar-foreground/60">{user.email}</p>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col">
          {links.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex shrink-0 items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent"
              activeProps={{ className: "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary" }}
            >
              <Icon className="size-4" /> {label}
            </Link>
          ))}
        </nav>
        <button
          onClick={() => setLang(currentLang === "fr" ? "en" : "fr")}
          className="mx-3 mt-auto flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent"
        >
          {currentLang === "fr" ? "English" : "Français"}
        </button>
        <button onClick={signOut} className="mx-3 mb-4 mt-2 flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent">
          <LogOut className="size-4" /> {t.signOut}
        </button>
      </aside>
      <main className="min-w-0 p-4 md:p-8">
        <form
          className="mb-6 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            const q = search.trim();
            navigate({ to: "/inventory", search: { q } });
          }}
        >
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchProducts}
            className="w-full rounded-full border bg-card px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
          />
        </form>
        <Outlet />
      </main>
    </div>
  );
}
