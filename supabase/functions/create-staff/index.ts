// Creates a staff sign-in (email + password) for the shop.
// Only a signed-in admin can call this. The service key stays on the server.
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

  // 2. Only admins may create staff.
  const { data: roles, error: roleErr } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id)
    .eq("role", "admin");
  if (roleErr) return json({ error: "Could not check permissions" }, 500);
  if (!roles || roles.length === 0) return json({ error: "Only admins can add staff" }, 403);

  // 3. Check the input.
  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Enter a valid email" }, 400);
  if (password.length < 8) return json({ error: "Password must be at least 8 characters" }, 400);

  // 4. Add the invite first, if there is none yet. The sign-up trigger gives the staff role when the user is created.
  const { data: existingInvite, error: existingErr } = await admin
    .from("staff_invites")
    .select("email")
    .eq("email", email)
    .maybeSingle();
  if (existingErr) return json({ error: existingErr.message }, 500);
  const addedInvite = !existingInvite;
  if (addedInvite) {
    const { error: inviteErr } = await admin.from("staff_invites").insert({ email });
    if (inviteErr) return json({ error: inviteErr.message }, 500);
  }

  // 5. Create the user with a password. Skip the confirmation email.
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createErr) {
    if (addedInvite) await admin.from("staff_invites").delete().eq("email", email);
    return json({ error: createErr.message }, 400);
  }

  // 6. Make sure the staff role is set, even if the trigger did not run.
  await admin
    .from("user_roles")
    .upsert({ user_id: created.user.id, role: "staff" }, { onConflict: "user_id,role" });

  return json({ ok: true, email });
});
