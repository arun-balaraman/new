import { NextResponse } from "next/server";
import { userClient } from "@/lib/supabase-server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") ?? "/create";
  // Only allow same-site relative redirects (no open redirect).
  const safeNext = next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/create";
  if (code) {
    const sb = await userClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeNext, url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=1", url.origin));
}
