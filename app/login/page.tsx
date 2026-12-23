"use client";
import { useState, useCallback, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { browserClient, emailLinkClient } from "@/lib/supabase-browser";
import { safeNext, NEXT_COOKIE } from "@/lib/safe-next";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Divider } from "@astryxdesign/core/Divider";
import { Banner } from "@astryxdesign/core/Banner";
import Page from "@/components/Page";
import GoogleButton from "./GoogleButton";

const ERRORS: Record<string, string> = {
  expired: "That sign-in link has expired or was already used. Enter your email to get a new one.",
  link: "That sign-in link didn't work. Enter your email to get a new one, or type the code from the email.",
  send: "We couldn't send the email. Please check the address and try again in a minute.",
  wait: "We just sent you a link. Please check your inbox (and spam), or wait a minute before asking for another one.",
  busy: "Lots of people are signing in right now, so we couldn't send your link. Please try again in a few minutes, or use Google.",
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
    if (!e) return null;
    return ERRORS[e] ?? ERRORS.link;
  });
  // Supabase puts the reason in the #hash, e.g. #error_code=otp_expired (only readable in the browser).
  useEffect(() => { if (location.hash.includes("otp_expired")) setError(ERRORS.expired); }, []);
  const onGoogleError = useCallback((m: string) => setError(m), []);
  const redirect = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  return (
    <Page width={480}>
      <Card padding={8} elevation="med">
        <VStack gap={5}>
          <VStack gap={2}>
            <Heading level={1}>Sign in to Filamint</Heading>
            <Text type="supporting" color="secondary">New here? Signing in creates your account and gives you 3 free designs or changes every day.</Text>
          </VStack>
          <GoogleButton next={next} redirectTo={redirect} onError={onGoogleError} />
          <Divider label="or get a sign-in link by email" />
          <form onSubmit={async (e) => {
            e.preventDefault(); setState("busy"); setError(null);
            // Remember where to go after the email link is clicked (it may open on another device, where this is simply ignored).
            document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=3600; samesite=lax`;
            const { error } = await emailLinkClient().auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/auth/finish?next=${encodeURIComponent(next)}` } });
            if (!error) setState("sent");
            else {
              setState("idle");
              const limited = error.status === 429 || error.code === "over_email_send_rate_limit";
              setError(!limited ? ERRORS.send : /after \d+ seconds/.test(error.message) ? ERRORS.wait : ERRORS.busy);
            }
          }}>
            <VStack gap={3}>
              <TextInput type="email" label="Email" isRequired placeholder="you@example.com" value={email} onChange={(v) => setEmail(v)} autoComplete="email" />
              <Button type="submit" variant="primary" width="100%" isLoading={state === "busy"}
                label={state === "sent" || state === "checking" ? "Send another link" : "Email me a link"} />
            </VStack>
          </form>
          {(state === "sent" || state === "checking") && (
            <>
              <Banner status="success" title="Check your inbox for the sign-in link." description="You can open it on any device. If the email shows a code, you can type it here instead." />
              <form onSubmit={async (e) => {
                e.preventDefault(); setState("checking"); setError(null);
                const { error } = await browserClient().auth.verifyOtp({ email, token: code.trim(), type: "email" });
                if (error) { setState("sent"); setError(ERRORS.code); } else location.href = next;
              }}>
                <VStack gap={3}>
                  <TextInput label="Code from the email" autoComplete="one-time-code" value={code}
                    onChange={(v) => setCode(v.replace(/\D/g, ""))} />
                  <Button type="submit" width="100%" isLoading={state === "checking"} isDisabled={code.trim().length < 6} label="Sign in with code" />
                </VStack>
              </form>
            </>
          )}
          {error && <Banner status="error" title={error} />}
        </VStack>
      </Card>
    </Page>
  );
}
export default function Login() { return <Suspense><LoginInner /></Suspense>; }
