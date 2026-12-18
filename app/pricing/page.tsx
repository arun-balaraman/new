import Link from "next/link";
import PayButton from "@/components/PayButton";
import { getUser, getProfile, isSubscribed } from "@/lib/supabase-server";
import { SUBSCRIBER_MONTHLY_MODELS } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function Pricing() {
  const user = await getUser();
  const sub = user ? isSubscribed(await getProfile(user.id)) : false;
  return (
    <div className="wrap" style={{ padding: "50px 20px", maxWidth: 820 }}>
      <h1>Pricing</h1>
      <div className="grid">
        <div className="card"><h3>Free</h3><div className="price">$0</div>
          <ul className="muted"><li>3 designs or changes every day</li><li>Every idea saved so you can change it later</li><li>STL download, no card needed</li></ul>
          {!user && <Link href="/login" className="btn ghost">Sign up free</Link>}</div>
        <div className="card" style={{ borderColor: "var(--mint)" }}><h3>Unlimited</h3><div className="price">$5 <small>AUD / month</small></div>
          <ul className="muted"><li>Unlimited designs and changes{SUBSCRIBER_MONTHLY_MODELS ? ` (fair use ${SUBSCRIBER_MONTHLY_MODELS} per 30 days)` : ""}</li><li>Ideas and photo to 3D</li><li>Cancel any time from your account</li></ul>
          {sub ? <span className="badge ok">You&apos;re subscribed</span>
            : user ? <PayButton endpoint="/api/checkout/subscription" label="Subscribe for $5/month" />
            : <Link href="/login?next=/pricing" className="btn">Sign in to subscribe</Link>}</div>
      </div>
      <p className="muted small" style={{ marginTop: 24 }}>Payments are processed securely by Stripe. We never see or store your card details.</p>
    </div>
  );
}
