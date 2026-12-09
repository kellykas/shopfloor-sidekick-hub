import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

// Reads a picture file as base64, for the server.
function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function StaffRow({ account, onSaved, onRemove }: { account: { id: string; email: string; name: string; avatarUrl: string; role: "admin" | "staff" }; onSaved: () => void; onRemove: (id: string) => void }) {
  const [name, setName] = useState(account.name);
  const [file, setFile] = useState<File | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const avatar = file ? { data: await readFile(file), type: file.type } : undefined;
      const { data, error } = await supabase.functions.invoke("manage-staff", {
        body: { action: "update", userId: account.id, name: name.trim(), avatar },
      });
      if (error) throw await functionError(error);
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      setFile(null);
      onSaved();
      toast.success("Saved.");
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <li className="space-y-3 p-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar>
            {account.avatarUrl && <AvatarImage src={account.avatarUrl} alt="" />}
            <AvatarFallback>{(account.name || account.email).slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="truncate">{account.email}</span>
        </div>
        <span className="flex items-center gap-3">
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">{account.role}</span>
          {account.role === "staff" && (
            <Button variant="ghost" size="sm" onClick={() => {
              if (window.confirm(`Remove ${account.email}? They will no longer be able to sign in.`)) onRemove(account.id);
            }}>
              Remove
            </Button>
          )}
        </span>
      </div>
      {account.role === "staff" && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) { toast.error("Enter a name"); return; }
            save.mutate();
          }}
        >
          <Input className="w-48" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input className="w-56" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <Button type="submit" size="sm" disabled={save.isPending}>Save</Button>
        </form>
      )}
    </li>
  );
}

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({ meta: [{ title: "Staff — Counter" }] }),
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  component: Staff,
});

// Reads the error text the server sent back, if any.
async function functionError(error: { message: string; context?: unknown }) {
  const ctx = error.context as { json?: () => Promise<{ error?: string }> } | undefined;
  const body = await ctx?.json?.().catch(() => undefined);
  return new Error(body?.error ?? error.message);
}

function Staff() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const accounts = useQuery({
    queryKey: ["staff_accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("manage-staff", { body: { action: "list" } });
      if (error) throw await functionError(error);
      if (data?.error) throw new Error(data.error);
      return (data.accounts ?? []) as { id: string; email: string; name: string; avatarUrl: string; role: "admin" | "staff" }[];
    },
  });

  // Creates the sign-in on the server. The staff member can sign in at once.
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("create-staff", {
        body: { email: email.trim(), password },
      });
      if (error) throw await functionError(error);
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      setEmail("");
      setPassword("");
      qc.invalidateQueries({ queryKey: ["staff_accounts"] });
      toast.success("Staff account created. Send them their email and password.");
    },
    onError: (e) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (userId: string) => {
      const { data, error } = await supabase.functions.invoke("manage-staff", {
        body: { action: "delete", userId },
      });
      if (error) throw await functionError(error);
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff_accounts"] });
      toast.success("Staff account removed.");
    },
    onError: (e) => toast.error(e.message),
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
        {(accounts.data ?? []).map((a) => (
          <StaffRow key={a.id} account={a} onRemove={(id) => remove.mutate(id)} onSaved={() => qc.invalidateQueries({ queryKey: ["staff_accounts"] })} />
        ))}
        {accounts.isSuccess && accounts.data.length === 0 && (
          <li className="p-4 text-sm text-muted-foreground">No staff added yet.</li>
        )}
        {accounts.isError && <li className="p-4 text-sm text-destructive">{(accounts.error as Error).message}</li>}
      </ul>
    </div>
  );
}
