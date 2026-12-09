import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({ meta: [{ title: "Staff — Counter" }] }),
  component: Staff,
});

function Staff() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const invites = useQuery({
    queryKey: ["staff_invites"],
    queryFn: async () => {
      const { data, error } = await supabase.from("staff_invites").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  }).data ?? [];

  // Creates the sign-in on the server. The staff member can sign in at once.
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("create-staff", {
        body: { email: email.trim(), password },
      });
      if (error) {
        const msg = await error.context?.json?.().then((b: { error?: string }) => b.error).catch(() => undefined);
        throw new Error(msg ?? error.message);
      }
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      setEmail("");
      setPassword("");
      qc.invalidateQueries({ queryKey: ["staff_invites"] });
      toast.success("Staff account created. Send them their email and password.");
    },
    onError: (e) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (e: string) => { const { error } = await supabase.from("staff_invites").delete().eq("email", e); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff_invites"] }),
  });

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Staff</h1>
        <p className="text-sm text-muted-foreground">Create a sign-in for a staff member. Send them their email and password.</p>
      </div>
      <form
        className="space-y-3 rounded-lg border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^\S+@\S+\.\S+$/.test(email.trim())) { toast.error("Enter a valid email"); return; }
          if (password.length < 8) { toast.error("Password must be at least 8 characters"); return; }
          create.mutate();
        }}
      >
        <Input type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input type="text" placeholder="Password (at least 8 characters)" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <Button type="submit" className="w-full" disabled={create.isPending}>Create staff account</Button>
      </form>
      <ul className="divide-y rounded-lg border bg-card">
        {invites.map((i) => (
          <li key={i.email} className="flex items-center justify-between p-3 text-sm">
            <span className="truncate">{i.email}</span>
            <Button variant="ghost" size="sm" onClick={() => remove.mutate(i.email)}>Remove</Button>
          </li>
        ))}
        {invites.length === 0 && <li className="p-4 text-sm text-muted-foreground">No staff added yet.</li>}
      </ul>
    </div>
  );
}
