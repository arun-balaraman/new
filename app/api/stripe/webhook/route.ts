import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { serverEnv } from "@/lib/env";
import { adminClient } from "@/lib/supabase-server";

export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  if (!sig) return new NextResponse("Missing signature", { status: 400 });
  const raw = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(raw, sig, serverEnv.stripeWebhookSecret);
  } catch {
    return new NextResponse("Invalid signature", { status: 400 });
  }

  const db = adminClient();
  const { data: seen } = await db.from("stripe_events").select("id").eq("id", event.id).maybeSingle();
  if (seen) return NextResponse.json({ received: true, duplicate: true });

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await onCheckout(event.data.object as Stripe.Checkout.Session);
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncSubscription((event.data.object as Stripe.Subscription).id);
        break;
    }
  } catch (e) {
    console.error("webhook", event.type, (e as Error).message);
    return new NextResponse("Handler error", { status: 500 }); // Stripe retries
  }

  await db.from("stripe_events").insert({ id: event.id });
  return NextResponse.json({ received: true });
}

async function onCheckout(session: Stripe.Checkout.Session) {
  if (session.mode === "subscription" && session.subscription) {
    await syncSubscription(typeof session.subscription === "string" ? session.subscription : session.subscription.id);
    return;
  }
  if (session.mode !== "payment" || session.payment_status !== "paid") return;
  if (session.metadata?.kind === "print_order") { await onPrintOrderPaid(session); return; }
  if (session.metadata?.kind !== "product") return;
  const userId = session.metadata.user_id;
  const productId = session.metadata.product_id;
  if (!userId || !productId) return;

  const db = adminClient();
  const { data: product } = await db.from("products").select("price_cents,currency").eq("id", productId).single();
  if (!product) throw new Error("product missing");
  if ((session.amount_total ?? 0) < product.price_cents || session.currency !== product.currency)
    throw new Error("amount mismatch");

  const { error } = await db.from("purchases").upsert(
    { user_id: userId, product_id: productId, stripe_session_id: session.id, amount_cents: session.amount_total },
    { onConflict: "user_id,product_id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

async function onPrintOrderPaid(session: Stripe.Checkout.Session) {
  const orderId = session.metadata?.order_id, userId = session.metadata?.user_id;
  if (!orderId || !userId) return;
  const db = adminClient();
  const { data: order } = await db.from("print_orders").select("id,user_id,status,price_cents,currency").eq("id", orderId).single();
  if (!order || order.user_id !== userId) throw new Error("print order missing");
  // A customer may cancel while a checkout tab is still open; if they then pay, the payment still counts.
  if (order.status !== "quoted" && order.status !== "cancelled") return; // already paid (retry)
  if ((session.amount_total ?? 0) < order.price_cents || session.currency !== order.currency) throw new Error("amount mismatch");
  const { error } = await db.from("print_orders").update({
    status: "paid", stripe_session_id: session.id, amount_paid_cents: session.amount_total,
    paid_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", orderId).in("status", ["quoted", "cancelled"]);
  if (error) throw new Error(error.message);
}

// Always re-read the subscription from Stripe so out-of-order events can't leave stale state.
async function syncSubscription(subscriptionId: string) {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const ourPrice = sub.items.data.some((i) => i.price.id === serverEnv.stripeSubscriptionPriceId);
  if (!ourPrice) return;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const item = sub.items.data[0] as Stripe.SubscriptionItem & { current_period_end?: number };
  const periodEnd = item?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end;

  const { error } = await adminClient().from("profiles").update({
    subscription_status: sub.status,
    subscription_id: sub.id,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
  }).eq("stripe_customer_id", customerId);
  if (error) throw new Error(error.message);
}
