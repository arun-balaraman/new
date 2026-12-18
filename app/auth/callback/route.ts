import { NextResponse } from "next/server";
import { userClient } from "@/lib/supabase-server";
import { safeNext } from "@/lib/safe-next";

// Google sign-in (and old-style email links) land here with ?code=.
// Email links in the new format carry ?token_hash= and are sent on to /auth/confirm,
// which asks for one click so email scanners can't use up the link first.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get("next"));
  const tokenHash = url.searchParams.get("token_hash");
  if (tokenHash) {
    const to = new URL("/auth/confirm", url.origin);
    to.searchParams.set("token_hash", tokenHash);
    to.searchParams.set("type", url.searchParams.get("type") ?? "email");
    to.searchParams.set("next", next);
    return NextResponse.redirect(to);
  }

  const code = url.searchParams.get("code");
  if (code) {
    const sb = await userClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
    // Most common cause: the link was opened in a different browser or app than the one
    // that asked for it (e.g. the phone's mail app), so the PKCE verifier cookie is missing.
    // Or it was already used. If they are signed in anyway, just carry on.
    const { data } = await sb.auth.getUser();
    if (data.user) return NextResponse.redirect(new URL(next, url.origin));
  }
  const reason = url.searchParams.get("error_code") === "otp_expired" ? "expired" : "link";
  return NextResponse.redirect(new URL(`/login?error=${reason}&next=${encodeURIComponent(next)}`, url.origin));
}
