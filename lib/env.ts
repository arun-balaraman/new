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
  /** Shared secret the 3D model designer project uses to call /api/designer/*. Optional. */
  get designerApiKey() { return process.env.DESIGNER_API_KEY ?? ""; },
  /** Optional URL that receives every new idea and change as a signed POST. */
  get designerWebhookUrl() { return process.env.DESIGNER_WEBHOOK_URL ?? ""; },
  /** Key the slicer on the shop PC uses for /api/slicer/*. Falls back to DESIGNER_API_KEY. */
  get slicerApiKey() { return process.env.SLICER_API_KEY || process.env.DESIGNER_API_KEY || ""; },
};

/**
 * Who makes the models. "claude" (default): ideas wait in a queue for Claude to design
 * (pulled from /api/designer/requests, finished files uploaded back). "meshy": instant AI generation.
 */
export const DESIGN_ENGINE: "claude" | "meshy" = process.env.DESIGN_ENGINE === "meshy" ? "meshy" : "claude";

/** Free accounts get this many changes (new ideas, edits or photo models) per day. */
export const FREE_CHANGES_PER_DAY = 3;
/** Subscriber fair-use cap per 30 days. 0 or unset = unlimited. */
export const SUBSCRIBER_MONTHLY_MODELS = Math.max(0, Number(process.env.SUBSCRIBER_MONTHLY_MODELS ?? 0) || 0);
/** "Today" for the free limit resets at midnight in this time zone. */
export const QUOTA_TIMEZONE = process.env.QUOTA_TIMEZONE || "Australia/Sydney";
/** How long a new idea usually takes to design, in minutes. Drives the countdown on "Your ideas". */
export const DESIGN_ETA_MINUTES = Math.min(24 * 60, Math.max(5, Number(process.env.DESIGN_ETA_MINUTES ?? 30) || 30));
