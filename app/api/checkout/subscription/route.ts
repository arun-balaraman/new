import { NextResponse } from "next/server";
import { ensureCustomer } from "@/lib/billing";
import { getProfile, getUser, isSubscribed } from "@/lib/supabase-server";
import { serverEnv } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { jsonError, rateLimit, sameOrigin } from "@/lib/security";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`checkout:${user.id}`, 10, 600))) return jsonError("Too many requests", 429);

  const profile = await getProfile(user.id);
  if (!profile) return jsonError("Profile missing", 500);
  if (isSubscribed(profile)) return jsonError("You're already subscribed", 409);

  const customerId = await ensureCustomer(user.id, user.email ?? undefined, profile.stripe_customer_id);
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{ price: serverEnv.stripeSubscriptionPriceId, quantity: 1 }],
    subscription_data: { metadata: { user_id: user.id } },
    success_url: `${serverEnv.siteUrl}/account?subscribed=1`,
    cancel_url: `${serverEnv.siteUrl}/pricing`,
  });
  return NextResponse.json({ url: session.url });
}
