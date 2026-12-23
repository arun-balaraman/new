"use client";
import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase-browser";
import { safeNext } from "@/lib/safe-next";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Spinner } from "@astryxdesign/core/Spinner";
import Page from "@/components/Page";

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
    <Page width={480}>
      <Card padding={8} elevation="med">
        <HStack gap={3} vAlign="center">
          {!failed && <Spinner size="lg" />}
          <Heading level={1}>{failed ? "Sign-in link didn't work" : "Signing you in…"}</Heading>
        </HStack>
      </Card>
    </Page>
  );
}
