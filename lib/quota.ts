import "server-only";
import { adminClient, getProfile, isSubscribed } from "./supabase-server";
import { FREE_CHANGES_PER_DAY, QUOTA_TIMEZONE, SUBSCRIBER_MONTHLY_MODELS } from "./env";

/** What the user has left. The real check happens in reserve_design_change; this is for display. */
export async function getQuota(userId: string) {
  const sub = isSubscribed(await getProfile(userId));
  if (sub) return { sub, unlimited: SUBSCRIBER_MONTHLY_MODELS === 0, used: 0, limit: SUBSCRIBER_MONTHLY_MODELS, left: Infinity };
  const { data } = await adminClient().rpc("changes_used_today", { p_user: userId, p_tz: QUOTA_TIMEZONE });
  const used = Number(data ?? 0);
  return { sub, unlimited: false, used, limit: FREE_CHANGES_PER_DAY, left: Math.max(FREE_CHANGES_PER_DAY - used, 0) };
}

export function quotaLine(q: Awaited<ReturnType<typeof getQuota>>) {
  if (q.sub) return q.unlimited ? "Unlimited plan" : `Unlimited plan (fair use ${q.limit} per 30 days)`;
  return `Free plan · ${q.left} of ${q.limit} changes left today`;
}
