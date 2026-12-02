import "server-only";
import Stripe from "stripe";
import { serverEnv } from "./env";

let client: Stripe | null = null;
export function stripe() {
  if (!client) client = new Stripe(serverEnv.stripeSecretKey);
  return client;
}
