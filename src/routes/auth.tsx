import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { currentLang, setLang, t } from "@/lib/i18n";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: t.signInTitle },
      { name: "description", content: t.signInDescription },
      { property: "og:title", content: t.signInTitle },
      { property: "og:description", content: t.signInDescription },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setError(t.wrongLogin);
          return;
        }
        navigate({ to: "/dashboard", replace: true });
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) {
          setError(error.message);
          return;
        }
        if (data.session) {
          navigate({ to: "/dashboard", replace: true });
        } else {
          setNotice(t.checkEmail);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-sidebar px-4">
      <div className="w-full max-w-sm rounded-lg bg-card p-8 shadow-xl">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{t.staffOnly}</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight">Counter</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.tagline}</p>

        <form className="mt-8 space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="email">{t.email}</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t.password}</Label>
            <Input
              id="password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button className="w-full" size="lg" type="submit" disabled={busy}>
            {busy ? t.pleaseWait : mode === "signin" ? t.signIn : t.createAccount}
          </Button>
        </form>

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        {notice && <p className="mt-3 text-sm text-muted-foreground">{notice}</p>}

        <button
          type="button"
          onClick={() => setLang(currentLang === "fr" ? "en" : "fr")}
          className="mt-6 block w-full text-center text-sm text-muted-foreground underline"
        >
          {currentLang === "fr" ? "English" : "Français"}
        </button>

        <button
          type="button"
          className="mt-6 w-full text-sm font-medium text-primary underline"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setError(null);
            setNotice(null);
          }}
        >
          {mode === "signin" ? t.newHere : t.haveAccount}
        </button>
      </div>
    </main>
  );
}
