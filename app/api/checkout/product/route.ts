import { NextResponse } from "next/server";
import { adminClient, getProfile, getUser } from "@/lib/supabase-server";
import { serverEnv } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { jsonError, rateLimit, sameOrigin, UUID_RE } from "@/lib/security";
import { ensureCustomer } from "@/lib/billing";
import { STORE_FREE } from "@/lib/store";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  if (STORE_FREE) return jsonError("Store files are free right now: just press Download", 409);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`checkout:${user.id}`, 10, 600))) return jsonError("Too many requests", 429);

  let productId: unknown;
  try { ({ productId } = await req.json()); } catch { return jsonError("Invalid request", 400); }
  if (typeof productId !== "string" || !UUID_RE.test(productId)) return jsonError("Invalid product", 400);

  const db = adminClient();
  // Price always comes from our database, never from the browser.
  const { data: product } = await db.from("products").select("id,title,price_cents,currency,published")
    .eq("id", productId).single();
  if (!product || !product.published) return jsonError("Product not found", 404);

  const { data: owned } = await db.from("purchases").select("id").eq("user_id", user.id).eq("product_id", productId).maybeSingle();
  if (owned) return jsonError("You already own this file", 409);

  const profile = await getProfile(user.id);
  const customerId = await ensureCustomer(user.id, user.email ?? undefined, profile?.stripe_customer_id ?? null);
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{
      quantity: 1,
      price_data: { currency: product.currency, unit_amount: product.price_cents, product_data: { name: product.title } },
    }],
    metadata: { kind: "product", user_id: user.id, product_id: product.id },
    success_url: `${serverEnv.siteUrl}/store?bought=${product.id}`,
    cancel_url: `${serverEnv.siteUrl}/store`,
  });
  return NextResponse.json({ url: session.url });
}
