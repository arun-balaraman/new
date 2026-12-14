"use client";
import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { browserClient } from "@/lib/supabase-browser";
import { safeNext, NEXT_COOKIE } from "@/lib/safe-next";

const ERRORS: Record<string, string> = {
  expired: "That sign-in link has expired or was already used. Enter your email to get a new one.",
  link: "That sign-in link didn't work. Enter your email to get a new one, or type the code from the email.",
  send: "We couldn't send the email. Please check the address and try again in a minute.",
  code: "That code didn't work. Check it and try again, or get a new email.",
};

function LoginInner() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "checking">("idle");
  const [error, setError] = useState<string | null>(() => {
    const e = params.get("error");
    return e ? ERRORS[e] ?? ERRORS.link : null;
  });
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
          e.preventDefault(); setState("busy"); setError(null);
          // Remember where to go after the email link is clicked (it may open on another device, where this is simply ignored).
          document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=3600; samesite=lax`;
          const { error } = await browserClient().auth.signInWithOtp({ email, options: { emailRedirectTo: redirect() } });
          if (error) { setState("idle"); setError(ERRORS.send); } else setState("sent");
        }}>
          <input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <button className="btn" style={{ width: "100%", marginTop: 12 }} disabled={state === "busy"}>
            {state === "busy" ? <span className="spin" /> : null} {state === "sent" || state === "checking" ? "Send another link" : "Email me a link"}
          </button>
        </form>
        {(state === "sent" || state === "checking") && (
          <>
            <div className="alert ok small">Check your inbox for the sign-in link. You can open it on any device. If the email shows a code, you can type it here instead.</div>
            <form onSubmit={async (e) => {
              e.preventDefault(); setState("checking"); setError(null);
              const { error } = await browserClient().auth.verifyOtp({ email, token: code.trim(), type: "email" });
              if (error) { setState("sent"); setError(ERRORS.code); } else location.href = next;
            }}>
              <input inputMode="numeric" autoComplete="one-time-code" placeholder="Code from the email" value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              <button className="btn ghost" style={{ width: "100%", marginTop: 12 }} disabled={state === "checking" || code.trim().length < 6}>
                {state === "checking" ? <span className="spin" /> : null} Sign in with code
              </button>
            </form>
          </>
        )}
        {error && <div className="alert err small">{error}</div>}
      </div>
    </div>
  );
}
export default function Login() { return <Suspense><LoginInner /></Suspense>; }
