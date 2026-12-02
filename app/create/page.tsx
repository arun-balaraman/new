import { redirect } from "next/navigation";
import Link from "next/link";
import { getUser, getProfile, isSubscribed, userClient } from "@/lib/supabase-server";
import { FREE_MODELS, SUBSCRIBER_MONTHLY_MODELS } from "@/lib/env";
import Creator from "./Creator";

export const dynamic = "force-dynamic";

export default async function CreatePage() {
  const user = await getUser();
  if (!user) redirect("/login?next=/create");
  const profile = await getProfile(user.id);
  const sub = isSubscribed(profile);
  // RLS: this query can only ever return the user's own rows.
  const { data: gens } = await (await userClient()).from("generations")
    .select("id,kind,prompt,status,created_at").order("created_at", { ascending: false }).limit(50);
  const list = gens ?? [];
  const since = Date.now() - 30 * 864e5;
  const used = list.filter((g) => g.status !== "failed" && (!sub || new Date(g.created_at).getTime() > since)).length;
  const limit = sub ? SUBSCRIBER_MONTHLY_MODELS : FREE_MODELS;

  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", flexWrap: "wrap", gap: 16 }}>
        <div><h1 style={{ margin: 0 }}>Create a 3D model</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>{sub ? "Maker plan" : "Free plan"} · {Math.max(limit - used, 0)} of {limit} models left{sub ? " this month" : ""}</p></div>
        {!sub && <Link href="/pricing" className="btn ghost sm">Upgrade for $2 AUD/month</Link>}
      </div>
      <div className="meter"><i style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>
      <Creator initial={list} outOfFree={!sub && used >= FREE_MODELS} />
    </div>
  );
}
