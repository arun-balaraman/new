import { NextResponse } from "next/server";
import { adminClient, getProfile, getUser } from "@/lib/supabase-server";
import { serverEnv } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { jsonError, rateLimit, sameOrigin, UUID_RE } from "@/lib/security";
import { ensureCustomer } from "@/lib/billing";

// Pay for a quoted 3DPAS order. The amount always comes from the database.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`checkout:${user.id}`, 10, 600))) return jsonError("Too many requests", 429);
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Order not found", 404);

  const db = adminClient();
  const { data: order } = await db.from("print_orders")
    .select("id,user_id,status,price_cents,currency,file_name,quantity,colours").eq("id", id).single();
  if (!order || order.user_id !== user.id) return jsonError("Order not found", 404);
  if (order.status !== "quoted" || !order.price_cents) return jsonError("This order isn't ready to pay for", 409);

  const profile = await getProfile(user.id);
  const customerId = await ensureCustomer(user.id, user.email ?? undefined, profile?.stripe_customer_id ?? null);
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{
      quantity: 1,
      price_data: {
        currency: order.currency, unit_amount: order.price_cents,
        product_data: {
          name: `3D print: ${order.file_name}`.slice(0, 250),
          description: `${order.quantity} × PETG in ${(order.colours as string[]).join(", ")}`,
        },
      },
    }],
    shipping_address_collection: { allowed_countries: ["AU"] },
    phone_number_collection: { enabled: true },
    metadata: { kind: "print_order", user_id: user.id, order_id: order.id },
    success_url: `${serverEnv.siteUrl}/print?paid=${order.id}`,
    cancel_url: `${serverEnv.siteUrl}/print`,
  });
  await db.from("print_orders").update({ stripe_session_id: session.id }).eq("id", order.id);
  return NextResponse.json({ url: session.url });
}
