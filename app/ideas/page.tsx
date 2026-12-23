import Link from "next/link";
import { getUser, userClient } from "@/lib/supabase-server";
import { getQuota, quotaLine } from "@/lib/quota";
import { DESIGN_ETA_MINUTES, FREE_CHANGES_PER_DAY } from "@/lib/env";
import Ideas, { type DesignRequest } from "./Ideas";

export const dynamic = "force-dynamic";

export default async function IdeasPage({ searchParams }: { searchParams: Promise<{ idea?: string }> }) {
  const { idea } = await searchParams;
  const draft = typeof idea === "string" ? idea.slice(0, 600) : "";
  const user = await getUser();
  if (!user) {
    return (
      <div className="wrap" style={{ padding: "50px 20px", maxWidth: 760 }}>
        <h1>Describe your idea, get a 3D design</h1>
        <p className="muted">Tell us what you want to print. A timer shows when your design will be ready, then you watch it print in 3D, pick colours and send it to our printer.</p>
        <div className="card">
          <textarea rows={4} disabled value={draft} placeholder="A wall hook shaped like a sleeping cat, with two screw holes" />
          <Link href={`/login?next=${encodeURIComponent(draft ? `/ideas?idea=${encodeURIComponent(draft)}` : "/ideas")}`} className="btn" style={{ width: "100%", marginTop: 14 }}>Sign in to start ({FREE_CHANGES_PER_DAY} free a day)</Link>
          <p className="muted small" style={{ marginBottom: 0 }}>In a hurry? <Link href="/make">Name signs, boxes, hooks and more are ready in seconds →</Link></p>
        </div>
      </div>
    );
  }

  const quota = await getQuota(user.id);
  // RLS: these queries only ever return the user's own rows.
  const { data, error } = await (await userClient()).from("design_requests")
    .select("id,title,latest_prompt,revision_count,designer_status,designer_note,updated_at,generations(id,revision,prompt,status,created_at)")
    .order("updated_at", { ascending: false }).limit(50);
  const requests = ((data ?? []) as DesignRequest[]).map((r) => ({
    ...r, generations: [...r.generations].sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0)),
  }));

  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", flexWrap: "wrap", gap: 16 }}>
        <div><h1 style={{ margin: 0 }}>Your ideas</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>{quotaLine(quota)}</p></div>
        {!quota.sub && <Link href="/pricing" className="btn ghost sm">Go unlimited for $5 AUD/month</Link>}
      </div>
      {!quota.sub && <div className="meter"><i style={{ width: `${Math.min(100, (quota.used / quota.limit) * 100)}%` }} /></div>}
      {error && <div className="alert warn small">Ideas aren&apos;t switched on yet. The site owner needs to run the latest database update.</div>}
      <Ideas initial={requests} outOfFree={!quota.sub && quota.left === 0} etaMinutes={DESIGN_ETA_MINUTES} draft={draft} />
    </div>
  );
}
