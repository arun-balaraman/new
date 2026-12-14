import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { userClient } from "@/lib/supabase-server";
import { safeNext, emailOtpType, NEXT_COOKIE } from "@/lib/safe-next";

export async function POST(req: Request) {
  const url = new URL(req.url);
  const form = await req.formData();
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = emailOtpType(String(form.get("type") ?? ""));
  const store = await cookies();
  const next = safeNext((form.get("next") as string | null) ?? store.get(NEXT_COOKIE)?.value);
  store.delete(NEXT_COOKIE);

  const sb = await userClient();
  if (tokenHash) {
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(new URL(next, url.origin), 303);
  }
  // Pressed twice, or already signed in: carry on.
  const { data } = await sb.auth.getUser();
  if (data.user) return NextResponse.redirect(new URL(next, url.origin), 303);
  return NextResponse.redirect(new URL(`/login?error=expired&next=${encodeURIComponent(next)}`, url.origin), 303);
}
