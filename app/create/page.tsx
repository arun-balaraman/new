import { redirect } from "next/navigation";
import Link from "next/link";
import { getUser, userClient } from "@/lib/supabase-server";
import { getQuota, quotaLine } from "@/lib/quota";
import Creator from "./Creator";
import { DESIGN_ENGINE } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function CreatePage() {
  if (DESIGN_ENGINE !== "meshy") redirect("/ideas");
  const user = await getUser();
  if (!user) redirect("/login?next=/create");
  const quota = await getQuota(user.id);
  // RLS: this query can only ever return the user's own rows.
  const { data: gens } = await (await userClient()).from("generations")
    .select("id,kind,prompt,status,created_at").eq("kind", "image").order("created_at", { ascending: false }).limit(50);

  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", flexWrap: "wrap", gap: 16 }}>
        <div><h1 style={{ margin: 0 }}>Photo to 3D</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>{quotaLine(quota)} · prefer words? <Link href="/ideas">Describe your idea</Link></p></div>
        {!quota.sub && <Link href="/pricing" className="btn ghost sm">Go unlimited for $5 AUD/month</Link>}
      </div>
      {!quota.sub && <div className="meter"><i style={{ width: `${Math.min(100, (quota.used / quota.limit) * 100)}%` }} /></div>}
      <Creator initial={gens ?? []} outOfFree={!quota.sub && quota.left === 0} />
    </div>
  );
}
