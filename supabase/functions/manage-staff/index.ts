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

  let body: { action?: unknown; userId?: unknown; name?: unknown; avatar?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }

  // Any signed-in user may read the name and picture of each staff account (for sales pages).
  if (body.action === "names") {
    const { data: roleRows, error: roleRowsErr } = await admin.from("user_roles").select("user_id, role");
    if (roleRowsErr) return json({ error: roleRowsErr.message }, 500);
    const roleOf = new Map((roleRows ?? []).map((r) => [r.user_id, r.role]));
    const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listErr) return json({ error: listErr.message }, 500);
    const names = list.users
      .filter((u) => roleOf.has(u.id))
      .map((u) => ({
        id: u.id,
        name: (u.user_metadata?.full_name as string | undefined) ?? "",
        avatarUrl: (u.user_metadata?.avatar_url as string | undefined) ?? "",
      }));
    return json({ names });
  }

  // 2. Only admins may manage staff.
  const { data: adminRoles, error: roleErr } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id)
    .eq("role", "admin");
  if (roleErr) return json({ error: "Could not check permissions" }, 500);
  if (!adminRoles || adminRoles.length === 0) return json({ error: "Only admins can manage staff" }, 403);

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
        avatarUrl: (u.user_metadata?.avatar_url as string | undefined) ?? "",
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

  // 5. Set a staff member's name and picture. The picture is a small JPEG, PNG or WebP as base64.
  if (body.action === "update") {
    const targetId = typeof body.userId === "string" ? body.userId : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    const avatar = body.avatar as { data?: unknown; type?: unknown } | undefined;
    if (!targetId) return json({ error: "Missing user" }, 400);
    if (!name) return json({ error: "Enter a name" }, 400);

    const { data: targetRoles, error: targetErr } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", targetId);
    if (targetErr) return json({ error: targetErr.message }, 500);
    if (!targetRoles?.some((r) => r.role === "staff")) return json({ error: "Only staff accounts can be edited here" }, 403);

    const { data: target, error: getErr } = await admin.auth.admin.getUserById(targetId);
    if (getErr || !target.user) return json({ error: "Account not found" }, 404);

    let avatarUrl = (target.user.user_metadata?.avatar_url as string | undefined) ?? "";
    if (avatar && typeof avatar.data === "string") {
      const type = typeof avatar.type === "string" ? avatar.type : "";
      const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string, string>)[type];
      if (!ext) return json({ error: "Use a JPEG, PNG or WebP picture" }, 400);
      const bytes = Uint8Array.from(atob(avatar.data), (c) => c.charCodeAt(0));
      if (bytes.length > 2 * 1024 * 1024) return json({ error: "Picture is too large" }, 400);

      const bucket = "staff-avatars";
      const { error: bucketGetErr } = await admin.storage.getBucket(bucket);
      if (bucketGetErr) {
        const { error: bucketErr } = await admin.storage.createBucket(bucket, { public: true, fileSizeLimit: 2 * 1024 * 1024 });
        if (bucketErr) return json({ error: bucketErr.message }, 500);
      }

      const path = `${targetId}.${ext}`;
      const { error: upErr } = await admin.storage.from(bucket).upload(path, bytes, { contentType: type, upsert: true });
      if (upErr) return json({ error: upErr.message }, 500);
      avatarUrl = `${url}/storage/v1/object/public/${bucket}/${path}?v=${Date.now()}`;
    }

    const { error: updErr } = await admin.auth.admin.updateUserById(targetId, {
      user_metadata: { ...target.user.user_metadata, full_name: name, avatar_url: avatarUrl },
    });
    if (updErr) return json({ error: updErr.message }, 500);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
});
