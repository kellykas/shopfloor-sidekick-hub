// Lists staff accounts and removes one. Only a signed-in admin can call this.
// The service key stays on the server.
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") ?? "";

  // 1. Who is calling?
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await caller.auth.getUser();
  if (userErr || !userData.user) return json({ error: "Not signed in" }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // 2. Only admins may manage staff.
  const { data: adminRoles, error: roleErr } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id)
    .eq("role", "admin");
  if (roleErr) return json({ error: "Could not check permissions" }, 500);
  if (!adminRoles || adminRoles.length === 0) return json({ error: "Only admins can manage staff" }, 403);

  let body: { action?: unknown; userId?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }

  // 3. List every account that has a role, with its role (admin or staff).
  if (body.action === "list") {
    const { data: roleRows, error: roleRowsErr } = await admin
      .from("user_roles")
      .select("user_id, role");
    if (roleRowsErr) return json({ error: roleRowsErr.message }, 500);
    const isAdmin = new Set((roleRows ?? []).filter((r) => r.role === "admin").map((r) => r.user_id));
    const isStaff = new Set((roleRows ?? []).filter((r) => r.role === "staff").map((r) => r.user_id));

    const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listErr) return json({ error: listErr.message }, 500);

    const accounts = list.users
      .filter((u) => isAdmin.has(u.id) || isStaff.has(u.id))
      .map((u) => ({
        id: u.id,
        email: u.email ?? "",
        name: (u.user_metadata?.full_name as string | undefined) ?? "",
        role: isAdmin.has(u.id) ? "admin" : "staff",
      }))
      .sort((a, b) => a.email.localeCompare(b.email));
    return json({ accounts });
  }

  // 4. Remove one staff account.
  if (body.action === "delete") {
    const targetId = typeof body.userId === "string" ? body.userId : "";
    if (!targetId) return json({ error: "Missing user" }, 400);
    if (targetId === userData.user.id) return json({ error: "You cannot remove your own account" }, 400);

    const { data: targetRoles, error: targetErr } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", targetId);
    if (targetErr) return json({ error: targetErr.message }, 500);
    if (targetRoles?.some((r) => r.role === "admin")) {
      return json({ error: "Admin accounts cannot be removed here" }, 403);
    }

    const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
    if (delErr) return json({ error: delErr.message }, 500);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
});
