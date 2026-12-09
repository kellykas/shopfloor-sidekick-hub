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
  const invites = useQuery({
    queryKey: ["staff_invites"],
    queryFn: async () => {
      const { data, error } = await supabase.from("staff_invites").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  }).data ?? [];
  const add = useMutation({
    mutationFn: async () => {
      const e = email.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(e)) throw new Error("Enter a valid email");
      const { error } = await supabase.from("staff_invites").insert({ email: e });
      if (error) throw error;
    },
    onSuccess: () => { setEmail(""); qc.invalidateQueries({ queryKey: ["staff_invites"] }); toast.success("Staff email added"); },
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
        <p className="text-sm text-muted-foreground">People who sign in with their email and password get access to the shop.</p>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Input type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button type="submit" disabled={add.isPending}>Add</Button>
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
