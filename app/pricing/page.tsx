import Link from "next/link";
import PayButton from "@/components/PayButton";
import { getUser, getProfile, isSubscribed } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function Pricing() {
  const user = await getUser();
  const sub = user ? isSubscribed(await getProfile(user.id)) : false;
  return (
    <div className="wrap" style={{ padding: "50px 20px", maxWidth: 820 }}>
      <h1>Pricing</h1>
      <div className="grid">
        <div className="card"><h3>Free</h3><div className="price">$0</div>
          <ul className="muted"><li>3 AI-generated models</li><li>STL download</li><li>No card needed</li></ul>
          {!user && <Link href="/login" className="btn ghost">Sign up free</Link>}</div>
        <div className="card" style={{ borderColor: "var(--mint)" }}><h3>Maker</h3><div className="price">$2 <small>AUD / month</small></div>
          <ul className="muted"><li>Keep generating after the free 3 (fair use up to 30 a month)</li><li>Photo and text to 3D</li><li>Cancel any time from your account</li></ul>
          {sub ? <span className="badge ok">You&apos;re subscribed</span>
            : user ? <PayButton endpoint="/api/checkout/subscription" label="Subscribe for $2/month" />
            : <Link href="/login?next=/pricing" className="btn">Sign in to subscribe</Link>}</div>
      </div>
      <p className="muted small" style={{ marginTop: 24 }}>Payments are processed securely by Stripe. We never see or store your card details.</p>
    </div>
  );
}
