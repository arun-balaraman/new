import "server-only";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

// Server-only secrets. Importing this file from a client component fails the build.
export const serverEnv = {
  get supabaseServiceRoleKey() { return required("SUPABASE_SERVICE_ROLE_KEY"); },
  get stripeSecretKey() { return required("STRIPE_SECRET_KEY"); },
  get stripeWebhookSecret() { return required("STRIPE_WEBHOOK_SECRET"); },
  get stripeSubscriptionPriceId() { return required("STRIPE_SUBSCRIPTION_PRICE_ID"); },
  get meshyApiKey() { return required("MESHY_API_KEY"); },
  get siteUrl() { return required("NEXT_PUBLIC_SITE_URL").replace(/\/$/, ""); },
};

export const FREE_MODELS = 3;
export const SUBSCRIBER_MONTHLY_MODELS = Number(process.env.SUBSCRIBER_MONTHLY_MODELS ?? 30);
