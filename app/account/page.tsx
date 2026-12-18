import { redirect } from "next/navigation";
import Link from "next/link";
import PayButton from "@/components/PayButton";
import { getUser, getProfile, isSubscribed, userClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function Account() {
  const user = await getUser();
  if (!user) redirect("/login?next=/account");
  const profile = await getProfile(user.id);
  const sub = isSubscribed(profile);
  const { data: purchases } = await (await userClient()).from("purchases")
    .select("product_id,created_at,products(title)").order("created_at", { ascending: false });

  return (
    <div className="wrap" style={{ padding: "40px 20px", maxWidth: 760 }}>
      <h1>Your account</h1>
      <div className="card">
        <p><strong>{user.email}</strong></p>
        <p>Plan: {sub ? <span className="badge ok">Unlimited · renews {profile?.current_period_end ? new Date(profile.current_period_end).toLocaleDateString("en-AU") : ""}</span> : <span className="badge">Free</span>}
          {profile?.subscription_status === "past_due" && <span className="badge bad" style={{ marginLeft: 8 }}>Payment failed</span>}</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {sub || profile?.stripe_customer_id ? <PayButton className="btn ghost" endpoint="/api/billing-portal" label="Manage billing" /> : null}
          {!sub && <Link className="btn" href="/pricing">Upgrade</Link>}
          <form action="/auth/signout" method="post"><button className="btn ghost">Sign out</button></form>
        </div>
      </div>
      <h2 style={{ marginTop: 36 }}>Purchased files</h2>
      <div className="card">
        {!purchases?.length && <p className="muted">No purchases yet. <Link href="/store">Visit the store</Link>.</p>}
        {purchases?.map((p) => (
          <div className="row" key={p.product_id}>
            <span>{(p.products as unknown as { title: string } | null)?.title ?? "File"}</span>
            <a className="btn sm" href={`/api/store/${p.product_id}/download`}>Download</a>
          </div>
        ))}
      </div>
    </div>
  );
}
