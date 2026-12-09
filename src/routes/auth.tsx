import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Counter" },
      { name: "description", content: "Staff sign in for Counter store manager." },
      { property: "og:title", content: "Sign in — Counter" },
      { property: "og:description", content: "Staff sign in for Counter store manager." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  return (
    <main className="grid min-h-screen place-items-center bg-sidebar px-4">
      <div className="w-full max-w-sm rounded-lg bg-card p-8 shadow-xl">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Staff only</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight">Counter</h1>
        <p className="mt-2 text-sm text-muted-foreground">Stock, checkout and sales for your shop.</p>
        <Button
          className="mt-8 w-full"
          size="lg"
          onClick={async () => {
            setError(null);
            const res = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
            if (res.error) setError("Sign-in didn't complete. Please try again.");
            else if (!res.redirected) navigate({ to: "/dashboard", replace: true });
          }}
        >
          Continue with Google
        </Button>
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </div>
    </main>
  );
}
