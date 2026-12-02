import { NextResponse } from "next/server";
import { userClient } from "@/lib/supabase-server";
import { sameOrigin } from "@/lib/security";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new NextResponse("Bad origin", { status: 403 });
  const sb = await userClient();
  await sb.auth.signOut();
  return NextResponse.redirect(new URL("/", req.url), 303);
}
