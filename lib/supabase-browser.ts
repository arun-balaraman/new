"use client";
import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export function browserClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}

/**
 * Only for asking Supabase to email a sign-in link. Uses the implicit flow, so the link carries
 * the session itself and works when opened in a different browser or a phone's mail app.
 * (The normal client uses PKCE, whose links only work in the browser that asked for them.)
 * /auth/finish then stores the session with browserClient().
 */
export function emailLinkClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
