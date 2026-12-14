"use client";
import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase-browser";
import { safeNext } from "@/lib/safe-next";

// Email sign-in links land here with the session in the #hash (implicit flow).
// Unlike the PKCE "code" flow, this works in any browser or mail app, not only the one
// where the link was requested (phones often open mail links in an in-app browser).
export default function Finish() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const h = new URLSearchParams(location.hash.slice(1));
    const next = safeNext(q.get("next"));
    const go = (path: string) => location.replace(path);
    if (q.get("code")) return go(`/auth/callback${location.search}`);
    if (q.get("token_hash")) return go(`/auth/confirm${location.search}`);
    const access_token = h.get("access_token");
    const refresh_token = h.get("refresh_token");
    if (!access_token || !refresh_token) {
      if (h.get("error_code") === "otp_expired") return go(`/login?error=expired&next=${encodeURIComponent(next)}`);
      setFailed(true);
      return go(`/login?error=link&next=${encodeURIComponent(next)}`);
    }
    history.replaceState(null, "", location.pathname + location.search); // drop tokens from the address bar
    browserClient().auth.setSession({ access_token, refresh_token }).then(({ error }) => {
      if (error) { setFailed(true); go(`/login?error=link&next=${encodeURIComponent(next)}`); }
      else go(next);
    });
  }, []);
  return (
    <div className="wrap" style={{ maxWidth: 440, padding: "70px 20px" }}>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>{failed ? "Sign-in link didn't work" : "Signing you in…"}</h2>
        {!failed && <span className="spin" />}
      </div>
    </div>
  );
}
