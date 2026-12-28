import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { t } from "@/lib/i18n";
import { isAdminRole, rolesForCaller, type Role } from "@/lib/roles";
import { exchangeRateQuery } from "@/lib/store";

type Account = { id: string; email: string; name: string; avatarUrl: string; role: Role };

const roleLabel = (role: Role) => t.roles[role] ?? role;

// Reads a picture file as base64, for the server.
function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function StaffRow({
  account,
  callerRole,
  onSaved,
  onRemove,
}: {
  account: Account;
  callerRole: Role;
  onSaved: () => void;
  onRemove: (id: string) => void;
}) {
  const [name, setName] = useState(account.name);
  const [file, setFile] = useState<File | null>(null);
  const [role, setRole] = useState<Role>(account.role);
  const editable = !isAdminRole(account.role);
  // A super admin can remove any other account, including an admin account.
  const canRemove = editable || callerRole === "superadmin";

  const save = useMutation({
    mutationFn: async () => {
      const avatar = file ? { data: await readFile(file), type: file.type } : undefined;
      const { data, error } = await supabase.functions.invoke("manage-staff", {
        body: { action: "update", userId: account.id, name: name.trim(), avatar, role },
      });
      if (error) throw await functionError(error);
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      setFile(null);
      onSaved();
      toast.success(role !== account.role ? t.roleSaved : t.saved);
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
          {!editable && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{roleLabel(account.role)}</span>
          )}
          {editable && (
            <select
              className="rounded-md border bg-background px-2 py-1 text-xs"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              aria-label={t.roleLabel}
            >
              {rolesForCaller(callerRole).map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r)}
                </option>
              ))}
            </select>
          )}
          {canRemove && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (window.confirm(t.removeConfirm(account.email))) onRemove(account.id);
              }}
            >
              {t.remove}
            </Button>
          )}
        </span>
      </div>
      {editable && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() && role === account.role) {
              toast.error(t.enterName);
              return;
            }
            save.mutate();
          }}
        >
          <Input className="w-48" placeholder={t.nameField} value={name} onChange={(e) => setName(e.target.value)} />
          <Input
            className="w-56"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <Button type="submit" size="sm" disabled={save.isPending}>
            {t.save}
          </Button>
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

// Admin only: sets the USD to FC rate. The database also blocks non-admins.
function ExchangeRateForm() {
  const qc = useQueryClient();
  const [rate, setRate] = useState("");
  const current = useQuery(exchangeRateQuery);

  const save = useMutation({
    mutationFn: async () => {
      const value = Number(rate);
      const { data: userData } = await supabase.auth.getUser();
      // The generated types do not list this table yet.
      const { error } = await (supabase as unknown as { from: (t: string) => { insert: (row: object) => Promise<{ error: Error | null }> } })
        .from("exchange_rates")
        .insert({ fc_per_usd: value, set_by: userData.user?.id ?? null });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exchange_rate"] });
      setRate("");
      toast.success(t.rateSaved);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <form
      className="space-y-3 rounded-lg border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const value = Number(rate);
        if (!(value > 0)) {
          toast.error(t.rateInvalid);
          return;
        }
        save.mutate();
      }}
    >
      <h2 className="font-semibold">{t.exchangeRate}</h2>
      <p className="text-sm text-muted-foreground">
        {current.data ? t.currentRate(Number(current.data.fc_per_usd)) : t.noRateSet}
      </p>
      <div className="flex gap-2">
        <Input type="number" min="0" step="any" placeholder={t.newRatePlaceholder} value={rate} onChange={(e) => setRate(e.target.value)} />
        <Button type="submit" disabled={save.isPending}>{t.saveRate}</Button>
      </div>
    </form>
  );
}

function Staff() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newRole, setNewRole] = useState<Role>("staff");

  const accounts = useQuery({
    queryKey: ["staff_accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("manage-staff", { body: { action: "list" } });
      if (error) throw await functionError(error);
      if (data?.error) throw new Error(data.error);
      return {
        accounts: (data.accounts ?? []) as Account[],
        me: (data.me?.role ?? "admin") as Role,
      };
    },
  });
  const callerRole = accounts.data?.me ?? "admin";

  // Creates the sign-in on the server. The staff member can sign in at once.
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("create-staff", {
        body: { email: email.trim(), password, role: newRole },
      });
      if (error) throw await functionError(error);
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      setEmail("");
      setPassword("");
      qc.invalidateQueries({ queryKey: ["staff_accounts"] });
      toast.success(t.staffCreated);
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
      qc.invalidateQueries({ queryKey: ["staff_names"] });
      toast.success(t.staffRemoved);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t.staff}</h1>
        <p className="text-sm text-muted-foreground">{t.staffIntro}</p>
      </div>
      <ExchangeRateForm />
      <form
        className="space-y-3 rounded-lg border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
            toast.error(t.validEmail);
            return;
          }
          if (password.length < 8) {
            toast.error(t.passwordTooShort);
            return;
          }
          create.mutate();
        }}
      >
        <Input type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          type="text"
          placeholder={t.passwordPlaceholder}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
        />
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {t.roleLabel}
          <select
            className="rounded-md border bg-background px-2 py-1 text-sm text-foreground"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as Role)}
          >
            {rolesForCaller(callerRole).map((r) => (
              <option key={r} value={r}>
                {roleLabel(r)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" className="w-full" disabled={create.isPending}>
          {t.createStaffAccount}
        </Button>
      </form>
      <ul className="divide-y rounded-lg border bg-card">
        {(accounts.data?.accounts ?? []).map((a) => (
          <StaffRow
            key={a.id}
            account={a}
            callerRole={callerRole}
            onRemove={(id) => remove.mutate(id)}
            onSaved={() => {
              qc.invalidateQueries({ queryKey: ["staff_accounts"] });
              qc.invalidateQueries({ queryKey: ["staff_names"] });
            }}
          />
        ))}
        {accounts.isSuccess && accounts.data.accounts.length === 0 && (
          <li className="p-4 text-sm text-muted-foreground">{t.noStaffYet}</li>
        )}
        {accounts.isError && <li className="p-4 text-sm text-destructive">{(accounts.error as Error).message}</li>}
      </ul>
    </div>
  );
}
