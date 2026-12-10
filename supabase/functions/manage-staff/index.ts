// Lists staff accounts, sets their role, name and picture, and removes one.
// Only a signed-in admin or super admin can call this. The service key stays on the server.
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

// Roles from most to least power.
const ROLES = ["superadmin", "admin", "manager", "accountant", "agent", "staff"] as const;
type Role = (typeof ROLES)[number];
const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as readonly string[]).includes(v);
const isAdminRole = (v: unknown) => v === "superadmin" || v === "admin";
const topRole = (roles: string[]): Role => ROLES.find((r) => roles.includes(r)) ?? "staff";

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

  let body: { action?: unknown; userId?: unknown; name?: unknown; avatar?: unknown; role?: unknown };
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

  // 2. Only admins and super admins may manage staff.
  const { data: callerRoles, error: roleErr } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id);
  if (roleErr) return json({ error: "Could not check permissions" }, 500);
  const callerRole = topRole((callerRoles ?? []).map((r) => r.role));
  if (!isAdminRole(callerRole)) return json({ error: "Only admins can manage staff" }, 403);
  const isSuperadmin = callerRole === "superadmin";

  // 3. List every account that has a role, with its job role.
  if (body.action === "list") {
    const { data: roleRows, error: roleRowsErr } = await admin.from("user_roles").select("user_id, role");
    if (roleRowsErr) return json({ error: roleRowsErr.message }, 500);
    const rolesOf = new Map<string, string[]>();
    for (const r of roleRows ?? []) rolesOf.set(r.user_id, [...(rolesOf.get(r.user_id) ?? []), r.role]);

    const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listErr) return json({ error: listErr.message }, 500);

    const accounts = list.users
      .filter((u) => rolesOf.has(u.id))
      .map((u) => ({
        id: u.id,
        email: u.email ?? "",
        name: (u.user_metadata?.full_name as string | undefined) ?? "",
        avatarUrl: (u.user_metadata?.avatar_url as string | undefined) ?? "",
        role: topRole(rolesOf.get(u.id) ?? []),
      }))
      .sort((a, b) => a.email.localeCompare(b.email));
    return json({ accounts, me: { role: callerRole } });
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
    // Only a super admin may remove an admin or super admin account.
    if (targetRoles?.some((r) => isAdminRole(r.role)) && !isSuperadmin) {
      return json({ error: "Only a super admin can remove an admin account" }, 403);
    }

    const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
    if (delErr) return json({ error: delErr.message }, 500);
    return json({ ok: true });
  }

  // 5. Set a staff member's role, name and picture. The picture is a small JPEG, PNG or WebP as base64.
  if (body.action === "update") {
    const targetId = typeof body.userId === "string" ? body.userId : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    const avatar = body.avatar as { data?: unknown; type?: unknown } | undefined;
    if (!targetId) return json({ error: "Missing user" }, 400);

    const { data: targetRoles, error: targetErr } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", targetId);
    if (targetErr) return json({ error: targetErr.message }, 500);
    if (!targetRoles || targetRoles.length === 0) return json({ error: "Account not found" }, 404);

    // Only a super admin may change an admin or super admin account.
    if (targetRoles.some((r) => isAdminRole(r.role)) && !isSuperadmin) {
      return json({ error: "Only a super admin can edit an admin account" }, 403);
    }

    // Change the role first, if a new one is given.
    if (body.role !== undefined) {
      if (!isRole(body.role)) return json({ error: "Unknown role" }, 400);
      if (targetId === userData.user.id) return json({ error: "You cannot change your own role" }, 400);
      if (isAdminRole(body.role) && !isSuperadmin) {
        return json({ error: "Only a super admin can give the admin role" }, 403);
      }

      const { error: clearErr } = await admin
        .from("user_roles")
        .delete()
        .eq("user_id", targetId)
        .neq("role", "staff");
      if (clearErr) return json({ error: clearErr.message }, 500);

      // Every staff member keeps the staff role, so they can open the shop pages.
      const rows: { user_id: string; role: Role }[] = [{ user_id: targetId, role: "staff" }];
      if (body.role !== "staff") rows.push({ user_id: targetId, role: body.role });
      const { error: roleInsErr } = await admin
        .from("user_roles")
        .upsert(rows, { onConflict: "user_id,role", ignoreDuplicates: true });
      if (roleInsErr) return json({ error: roleInsErr.message }, 500);
    }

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
      user_metadata: {
        ...target.user.user_metadata,
        full_name: name || ((target.user.user_metadata?.full_name as string | undefined) ?? ""),
        avatar_url: avatarUrl,
      },
    });
    if (updErr) return json({ error: updErr.message }, 500);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
});
