"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { postJson } from "@/lib/fetchjson";
import { matchIdea, toolHref } from "@/lib/instant/match";

type Rev = { id: string; revision: number | null; prompt: string | null; status: string; created_at: string };
export type DesignRequest = {
  id: string; title: string; latest_prompt: string; revision_count: number;
  designer_status: string; designer_note: string | null; updated_at: string; generations: Rev[];
};
type Err = { msg: string; upgrade?: boolean } | null;

const DESIGNER_LABEL: Record<string, string> = { new: "Sent to our designers", in_progress: "Designer working on it", done: "Designer finished" };
const busyStatus = (s: string) => s === "processing" || s === "pending";
const pollStatus = busyStatus;

function Status({ g, requestId, working }: { g: Rev; requestId: string; working?: boolean }) {
  if (g.status === "succeeded") return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <Link className="btn sm" href={`/ideas/${requestId}?v=${g.revision}`}>View and print</Link>
      <a className="btn ghost sm" href={`/api/generations/${g.id}/download`}>Download</a>
    </div>
  );
  if (g.status === "failed") return <span className="badge bad">Failed · not counted</span>;
  if (g.status === "pending") return working
    ? <span className="badge ok"><span className="spin" style={{ width: 10, height: 10 }} /> Processing</span>
    : <span className="badge">Being designed</span>;
  return <span className="badge"><span className="spin" style={{ width: 10, height: 10 }} /> Designing</span>;
}

const two = (n: number) => String(n).padStart(2, "0");
function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** Counts down to when a new design is usually ready. The card flips to "View and print" by itself when it lands. */
function Countdown({ since, etaMinutes, working }: { since: string; etaMinutes: number; working: boolean }) {
  const start = new Date(since).getTime(), total = etaMinutes * 60_000;
  // Starts from `since` so the server and browser render the same thing, then ticks every second.
  const [now, setNow] = useState(start);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = start + total - now, late = left <= 0;
  const pct = Math.min(100, Math.max(0, ((now - start) / total) * 100));
  return (
    <div className="timer" role="status">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <strong>{late ? "Almost there" : working ? "Our designer is on it" : "Your design is on its way"}</strong>
        <span className="clock" aria-live="off">{late ? "any minute" : clock(left)}</span>
      </div>
      <div className="meter" style={{ margin: 0 }}><i style={{ width: `${late ? 100 : pct}%`, opacity: late ? 0.5 : 1 }} /></div>
      <span className="muted small">
        {late
          ? "This one is taking a little longer than usual. Keep this page open: it updates by itself, and your design stays saved here."
          : `Usually ready within ${etaMinutes} minutes. When the timer finishes you can watch it print in 3D, pick colours and send it to our printer.`}
      </span>
    </div>
  );
}

export default function Ideas({ initial, outOfFree, etaMinutes, draft = "" }: { initial: DesignRequest[]; outOfFree: boolean; etaMinutes: number; draft?: string }) {
  const [reqs, setReqs] = useState(initial);
  const [idea, setIdea] = useState(draft);
  const instant = useMemo(() => (idea.trim().length > 2 ? matchIdea(idea) : null), [idea]);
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
      setReqs((cur) => cur.map((r) => ({
        ...r,
        designer_status: r.generations.some((g) => updates.get(g.id) === "succeeded") ? "done" : r.designer_status,
        generations: r.generations.map((g) => ({ ...g, status: updates.get(g.id) ?? g.status })),
      })));
    }, pending.some((g) => g.status === "processing") ? 6000 : 20000);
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
        <p className="muted small">Mention the style (low-poly, realistic, cartoon), rough size, and anything that helps printing, like a flat base. Each idea is saved here so you can come back and change it. A timer shows when your design will be ready. Then you can watch it print in 3D, pick colours and send it to our printer.</p>
        {instant && <div className="alert ok small">Don&apos;t want to wait? <Link href={toolHref(instant.tool, instant.params)}><strong>Make this {instant.tool.name.toLowerCase()} now →</strong></Link>{instant.exact ? "" : " For the special shape you described, our designer is the better choice."}</div>}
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
              {latest && <Status g={latest} requestId={r.id} working={r.designer_status === "in_progress"} />}
            </div>
            {latest && busyStatus(latest.status) && <Countdown since={latest.created_at} etaMinutes={etaMinutes} working={r.designer_status === "in_progress"} />}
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
                    <Status g={g} requestId={r.id} />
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
