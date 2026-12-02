import "server-only";
import { adminClient, getProfile } from "./supabase-server";
import { stripe } from "./stripe";

export async function ensureCustomer(userId: string, email: string | undefined, existing: string | null) {
  if (existing) return existing;
  const customer = await stripe().customers.create({ email, metadata: { user_id: userId } },
    { idempotencyKey: `customer-${userId}` });
  await adminClient().from("profiles").update({ stripe_customer_id: customer.id }).eq("id", userId).is("stripe_customer_id", null);
  const again = await getProfile(userId);
  return again?.stripe_customer_id ?? customer.id;
}
