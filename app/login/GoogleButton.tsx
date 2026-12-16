"use client";
import { useEffect, useRef, useState } from "react";
import { browserClient } from "@/lib/supabase-browser";
import { Button } from "@astryxdesign/core/Button";

type Gsi = {
  accounts: { id: {
    initialize(o: Record<string, unknown>): void;
    renderButton(el: HTMLElement, o: Record<string, unknown>): void;
  } };
};
declare global { interface Window { google?: Gsi } }

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Google sign-in. With NEXT_PUBLIC_GOOGLE_CLIENT_ID set, uses Google's own button on this page, so
 * Google's screen says "continue to filamint" (this site) instead of the Supabase project address.
 * Without it, falls back to the redirect flow through Supabase.
 */
export default function GoogleButton({ next, redirectTo, onError }: { next: string; redirectTo: () => string; onError: (m: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!CLIENT_ID) return;
    let cancelled = false;
    const start = async () => {
      if (cancelled || !window.google || !box.current) return;
      const raw = crypto.randomUUID() + crypto.randomUUID();
      const hashed = await sha256Hex(raw);
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        nonce: hashed,
        use_fedcm_for_prompt: true,
        callback: async ({ credential }: { credential: string }) => {
          const { error } = await browserClient().auth.signInWithIdToken({ provider: "google", token: credential, nonce: raw });
          if (error) onError("Google sign-in didn't work. Please try again.");
          else location.href = next;
        },
      });
      window.google.accounts.id.renderButton(box.current, {
        theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: box.current.offsetWidth || 360,
      });
      setReady(true);
    };
    if (window.google) start();
    else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => { start(); };
      document.head.appendChild(s);
    }
    return () => { cancelled = true; };
  }, [next, onError]);

  const fallback = (
    <Button label="Continue with Google" width="100%" size="lg" onClick={() =>
      browserClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } })} />
  );
  if (!CLIENT_ID) return fallback;
  return (
    <div style={{ minHeight: 44, display: "flex", justifyContent: "center" }}>
      <div ref={box} style={{ width: "100%", display: "flex", justifyContent: "center" }} />
      {!ready && null}
    </div>
  );
}
