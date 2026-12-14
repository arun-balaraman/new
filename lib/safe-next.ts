/** Only allow same-site relative paths after sign-in (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/ideas") {
  if (!next) return fallback;
  return next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : fallback;
}

/** Cookie the login page sets so the email link can send people back where they started. */
export const NEXT_COOKIE = "fm_next";

/** OTP types Supabase accepts with a token_hash. */
export const EMAIL_OTP_TYPES = ["email", "magiclink", "signup", "invite", "recovery", "email_change"] as const;
export type EmailOtpType = (typeof EMAIL_OTP_TYPES)[number];
export function emailOtpType(t: string | null | undefined): EmailOtpType {
  return (EMAIL_OTP_TYPES as readonly string[]).includes(t ?? "") ? (t as EmailOtpType) : "email";
}
