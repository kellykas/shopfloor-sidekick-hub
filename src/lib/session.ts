// Cached staff access check.
// It reads the session from local storage, so moving between pages does not wait for the network.
import { supabase } from "@/integrations/supabase/client";
import { isAdminRole } from "@/lib/roles";
import type { User } from "@supabase/supabase-js";

export type Gate = { user: User | null; isStaff: boolean; isAdmin: boolean };

let cached: Promise<Gate> | null = null;

async function readGate(): Promise<Gate> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user ?? null;
  if (!user) return { user: null, isStaff: false, isAdmin: false };

  const readRoles = () => supabase.from("user_roles").select("role").eq("user_id", user.id);
  let { data: roles } = await readRoles();
  let list = (roles ?? []) as { role: string }[];

  // No role yet: an invite may give this account the staff role. This runs once, not on every page.
  if (list.length === 0) {
    const { data: claimed } = await supabase.rpc("claim_staff_invite");
    if (claimed === true) list = ((await readRoles()).data ?? []) as { role: string }[];
  }

  return {
    user,
    isStaff: list.length > 0,
    isAdmin: list.some((r) => isAdminRole(r.role)),
  };
}

// Reads the access check from the cache, or loads it one time.
export function loadGate(): Promise<Gate> {
  if (!cached) {
    cached = readGate().catch((e) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}

// Drops the cache after a sign in, a sign out or a change to the account.
export function clearGate() {
  cached = null;
}
