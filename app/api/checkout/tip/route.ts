import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { clientIp, jsonError, rateLimit, sameOrigin } from "@/lib/security";
import { TIP_AMOUNTS_CENTS } from "@/lib/store";

/** "Buy us a coffee": a one-off tip through Stripe Checkout. No account needed; nothing is unlocked by it. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  if (!(await rateLimit(`tip:${clientIp(req)}`, 10, 600))) return jsonError("Too many requests", 429);

  let cents: unknown;
  try { ({ cents } = await req.json()); } catch { return jsonError("Invalid request", 400); }
  if (typeof cents !== "number" || !(TIP_AMOUNTS_CENTS as readonly number[]).includes(cents)) return jsonError("Invalid amount", 400);

  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    submit_type: "donate",
    line_items: [{
      quantity: 1,
      price_data: { currency: "aud", unit_amount: cents, product_data: { name: "A coffee for the Filamint designers" } },
    }],
    metadata: { kind: "tip" },
    success_url: `${serverEnv.siteUrl}/store?thanks=1`,
    cancel_url: `${serverEnv.siteUrl}/store`,
  });
  return NextResponse.json({ url: session.url });
}
