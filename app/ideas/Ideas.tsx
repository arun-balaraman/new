"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { postJson } from "@/lib/fetchjson";

type Rev = { id: string; revision: number | null; prompt: string | null; status: string; created_at: string };
export type DesignRequest = {
  id: string; title: string; latest_prompt: string; revision_count: number;
  designer_status: string; designer_note: string | null; updated_at: string; generations: Rev[];
};
type Err = { msg: string; upgrade?: boolean } | null;

const DESIGNER_LABEL: Record<string, string> = { new: "Sent to our designers", in_progress: "Designer working on it", done: "Designer finished" };
const busyStatus = (s: string) => s === "processing" || s === "pending";
// Only AI generations ("processing") finish within minutes; queued ideas ("pending") wait for a designer.
const pollStatus = (s: string) => s === "processing";

function Status({ g, working }: { g: Rev; working?: boolean }) {
  if (g.status === "succeeded") return <a className="btn sm" href={`/api/generations/${g.id}/download`}>Download</a>;
  if (g.status === "failed") return <span className="badge bad">Failed · not counted</span>;
  if (g.status === "pending") return working
    ? <span className="badge ok"><span className="spin" style={{ width: 10, height: 10 }} /> Processing</span>
    : <span className="badge">In the design queue</span>;
  return <span className="badge"><span className="spin" style={{ width: 10, height: 10 }} /> Designing</span>;
}

export default function Ideas({ initial, outOfFree }: { initial: DesignRequest[]; outOfFree: boolean }) {
  const [reqs, setReqs] = useState(initial);
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState<string | null>(null); // "new" or a request id
  const [err, setErr] = useState<Err>(outOfFree ? { msg: "You've used today's free changes. They reset at midnight.", upgrade: true } : null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const router = useRouter();

  // Fresh data from the server (after router.refresh) replaces what's shown.
  useEffect(() => { setReqs(initial); }, [initial]);

  // While an idea waits for our designer, re-check every 30 seconds so "Processing" and the
  // Download button appear without the customer reloading. Paused while they're editing.
  const waiting = reqs.some((r) => r.generations[0]?.status === "pending");
  useEffect(() => {
    if (!waiting || editing) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 30000);
    return () => clearInterval(t);
  }, [waiting, editing, router]);

  // Poll revisions that are still being designed.
  useEffect(() => {
    const pending = reqs.flatMap((r) => r.generations).filter((g) => pollStatus(g.status));
    if (!pending.length) return;
    const t = setTimeout(async () => {
      const updates = new Map<string, string>();
      await Promise.all(pending.map(async (g) => {
        const r = await fetch(`/api/generations/${g.id}`); const d = await r.json().catch(() => ({}));
        if (d.status) updates.set(g.id, d.status);
      }));
      setReqs((cur) => cur.map((r) => ({ ...r, generations: r.generations.map((g) => ({ ...g, status: updates.get(g.id) ?? g.status })) })));
    }, 6000);
    return () => clearTimeout(t);
  }, [reqs]);

  async function send(prompt: string, requestId?: string) {
    setBusy(requestId ?? "new"); setErr(null);
    const r = await postJson("/api/generate", { kind: "text", prompt, requestId });
    setBusy(null);
    if (!r.ok) { setErr({ msg: r.data.error ?? "Something went wrong", upgrade: r.data.upgrade }); return false; }
    const now = new Date().toISOString();
    const rev: Rev = { id: r.data.id, revision: r.data.revision, prompt, status: r.data.status ?? "processing", created_at: now };
    setReqs((cur) => {
      const existing = cur.find((x) => x.id === r.data.requestId);
      const updated: DesignRequest = existing
        ? { ...existing, latest_prompt: prompt, revision_count: r.data.revision, designer_status: "new", updated_at: now, generations: [rev, ...existing.generations] }
        : { id: r.data.requestId, title: prompt.slice(0, 80), latest_prompt: prompt, revision_count: 1, designer_status: "new", designer_note: null, updated_at: now, generations: [rev] };
      return [updated, ...cur.filter((x) => x.id !== updated.id)];
    });
    return true;
  }

  return (
    <div style={{ display: "grid", gap: 24, marginTop: 24 }}>
      <div className="card">
        <label htmlFor="idea"><h3>What should we design?</h3></label>
        <textarea id="idea" rows={4} maxLength={600} value={idea} onChange={(e) => setIdea(e.target.value)}
          placeholder="A wall hook shaped like a sleeping cat, flat back, two screw holes" />
        <p className="muted small">Mention the style (low-poly, realistic, cartoon), rough size, and anything that helps printing, like a flat base. Each idea is saved here so you can come back and change it. Our designer works through new ideas every day, and your file appears here when it&apos;s ready.</p>
        {err && <div className="alert warn small">{err.msg} {err.upgrade && <Link href="/pricing">Go unlimited for $5 AUD/month →</Link>}</div>}
        <button className="btn" style={{ width: "100%", marginTop: 14 }} disabled={busy !== null || idea.trim().length < 3}
          onClick={async () => { if (await send(idea.trim())) setIdea(""); }}>
          {busy === "new" ? <><span className="spin" /> Starting…</> : "Design it"}
        </button>
      </div>

      {!reqs.length && <p className="muted">Your ideas will appear here.</p>}
      {reqs.map((r) => {
        const latest = r.generations[0];
        const older = r.generations.slice(1);
        return (
          <div className="card" key={r.id}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "start" }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3 style={{ overflowWrap: "anywhere" }}>{r.title}</h3>
                <div className="muted small">Version {r.revision_count} · updated {new Date(r.updated_at).toLocaleString("en-AU")} · <span className="badge">{DESIGNER_LABEL[r.designer_status] ?? r.designer_status}</span></div>
              </div>
              {latest && <Status g={latest} working={r.designer_status === "in_progress"} />}
            </div>
            {r.designer_note && <div className="alert ok small">Note from our designer: {r.designer_note}</div>}

            {editing?.id === r.id ? (
              <div style={{ marginTop: 14 }}>
                <label htmlFor={`e-${r.id}`} className="small">Edit the description. Your new version is designed from this text.</label>
                <textarea id={`e-${r.id}`} rows={4} maxLength={600} value={editing.text} onChange={(e) => setEditing({ id: r.id, text: e.target.value })} />
                <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                  <button className="btn sm" disabled={busy !== null || editing.text.trim().length < 3}
                    onClick={async () => { if (await send(editing.text.trim(), r.id)) setEditing(null); }}>
                    {busy === r.id ? <><span className="spin" /> Starting…</> : "Make this change"}
                  </button>
                  <button className="btn ghost sm" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button className="btn ghost sm" style={{ marginTop: 14 }} disabled={busy !== null || (latest && busyStatus(latest.status))}
                onClick={() => setEditing({ id: r.id, text: r.latest_prompt })}>Change this design</button>
            )}

            {older.length > 0 && (
              <details style={{ marginTop: 12 }}>
                <summary className="muted small" style={{ cursor: "pointer" }}>Earlier versions ({older.length})</summary>
                {older.map((g) => (
                  <div className="row" key={g.id}>
                    <div style={{ minWidth: 0 }}>
                      <div className="small" style={{ overflowWrap: "anywhere" }}>v{g.revision}: {g.prompt}</div>
                      <div className="muted small">{new Date(g.created_at).toLocaleString("en-AU")}</div>
                    </div>
                    <Status g={g} />
                  </div>
                ))}
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
