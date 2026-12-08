"use client";
import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { browserClient } from "@/lib/supabase-browser";

function LoginInner() {
  const params = useSearchParams();
  const rawNext = params.get("next") ?? "/create";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/create";
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">(params.get("error") ? "error" : "idle");
  const redirect = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  return (
    <div className="wrap" style={{ maxWidth: 440, padding: "70px 20px" }}>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Sign in to Filamint</h2>
        <p className="muted small">New here? Signing in creates your account and gives you 3 free designs or changes every day.</p>
        <button className="btn ghost" style={{ width: "100%" }} onClick={() =>
          browserClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirect() } })}>
          Continue with Google
        </button>
        <p className="muted small" style={{ textAlign: "center" }}>or get a sign-in link by email</p>
        <form onSubmit={async (e) => {
          e.preventDefault(); setState("busy");
          const { error } = await browserClient().auth.signInWithOtp({ email, options: { emailRedirectTo: redirect() } });
          setState(error ? "error" : "sent");
        }}>
          <input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <button className="btn" style={{ width: "100%", marginTop: 12 }} disabled={state === "busy"}>
            {state === "busy" ? <span className="spin" /> : null} Email me a link
          </button>
        </form>
        {state === "sent" && <div className="alert ok small">Check your inbox for the sign-in link.</div>}
        {state === "error" && <div className="alert err small">Sign-in didn&apos;t work. Please try again.</div>}
      </div>
    </div>
  );
}
export default function Login() { return <Suspense><LoginInner /></Suspense>; }
