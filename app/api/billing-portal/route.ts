import { NextResponse } from "next/server";
import { getProfile, getUser } from "@/lib/supabase-server";
import { serverEnv } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { jsonError, sameOrigin } from "@/lib/security";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  const profile = await getProfile(user.id);
  if (!profile?.stripe_customer_id) return jsonError("No billing account yet", 404);
  const s = await stripe().billingPortal.sessions.create({
    customer: profile.stripe_customer_id, return_url: `${serverEnv.siteUrl}/account`,
  });
  return NextResponse.json({ url: s.url });
}
