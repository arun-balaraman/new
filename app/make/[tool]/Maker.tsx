"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/fetchjson";
import { DesignError, Engine } from "@/lib/instant/engine";
import { toolHref } from "@/lib/instant/match";
import { buildDesign, sizeOf, toolById, type MeshPart, type Params } from "@/lib/instant/tools";
import { estimateFromMesh, PETG_HEX, quotePrint } from "@/lib/print-pricing";

const InstantPreview = dynamic(() => import("@/components/InstantPreview"), { ssr: false });
const COLOURS = [PETG_HEX.Green, PETG_HEX.White, PETG_HEX.Red]; // same order as the colour picker that follows

let engine: Promise<Engine> | null = null;
const getEngine = () => (engine ??= Engine.create(async (name) => {
  const r = await fetch(`/instant/${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}).catch((e) => { engine = null; throw e; }));

export default function Maker({ toolId, initial, signedIn }: { toolId: string; initial: Params; signedIn: boolean }) {
  const tool = toolById(toolId)!;
  const router = useRouter();
  const [params, setParams] = useState(initial);
  const [parts, setParts] = useState<MeshPart[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [err, setErr] = useState<{ msg: string; upgrade?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const turn = useRef(0);
  const work = useRef<Promise<unknown>>(Promise.resolve());

  // Rebuild shortly after each change. Builds run one at a time, and only the newest one is shown.
  useEffect(() => {
    const mine = ++turn.current;
    const t = setTimeout(() => {
      work.current = work.current.then(async () => {
        if (mine !== turn.current) return;
        try {
          const built = await buildDesign(await getEngine(), tool, params);
          if (mine === turn.current) { setParts(built); setProblem(null); }
        } catch (e) {
          if (mine !== turn.current) return;
          if (!(e instanceof DesignError)) console.error(e);
          setProblem(e instanceof DesignError ? e.message : "The 3D view couldn't load. Check your connection and reload the page.");
        }
      });
    }, 60);
    // Settings live in the address, so they survive signing in and can be shared.
    const u = setTimeout(() => history.replaceState(history.state, "", toolHref(tool, params)), 400);
    return () => { clearTimeout(t); clearTimeout(u); };
  }, [params, tool]);

  const size = useMemo(() => (parts.length ? sizeOf(parts) : null), [parts]);
  const quote = useMemo(() => {
    if (!parts.length) return null;
    const est = estimateFromMesh(parts.reduce((n, p) => n + p.volume, 0), parts.reduce((n, p) => n + p.area, 0));
    return quotePrint(est.grams, est.seconds, 1, 1);
  }, [parts]);
  const set = (key: string, value: string | number | boolean) => { setErr(null); setParams((p) => ({ ...p, [key]: value })); };

  async function save() {
    setSaving(true); setErr(null);
    try {
      const r = await postJson("/api/instant", { tool: tool.id, params });
      if (r.ok) { router.push(`/ideas/${r.data.requestId}`); return; } // stay busy until the next page shows
      setErr({ msg: r.data.error ?? "Could not save your design. Please try again.", upgrade: r.data.upgrade });
    } catch { setErr({ msg: "Could not reach the site. Check your connection and try again." }); }
    setSaving(false);
  }

  return (
    <div className="studio">
      <div>
        <div className="stage" style={{ opacity: problem && parts.length ? 0.45 : 1 }}>
          <InstantPreview parts={parts} colours={COLOURS} stand={tool.stand} label={`3D view of your ${tool.name.toLowerCase()}. Drag to turn it.`} />
          {!parts.length && !problem && <div className="stage-tag"><i />Loading 3D</div>}
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>{size ? <>{size.map((s) => s.toFixed(0)).join(" × ")} mm on the plate{tool.stand ? ", printed on its side" : ""} · </> : null}Drag to turn it. You pick the colours after you save.</p>
      </div>
      <div className="card">
        {tool.fields.map((f) => {
          const id = `f-${f.key}`, v = params[f.key];
          return (
            <div key={f.key}>
              {f.type === "toggle" ? (
                <label htmlFor={id} className="check"><input id={id} type="checkbox" checked={v as boolean} onChange={(e) => set(f.key, e.target.checked)} />{f.label}</label>
              ) : (
                <label htmlFor={id} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                  <span>{f.label}</span>{f.type === "range" && <output htmlFor={id} className="muted">{v}{f.unit === "°" ? "°" : f.unit ? ` ${f.unit}` : ""}</output>}
                </label>
              )}
              {f.type === "text" && <input id={id} value={v as string} maxLength={f.maxLength} autoComplete="off" onChange={(e) => set(f.key, e.target.value)} />}
              {f.type === "range" && <input id={id} type="range" min={f.min} max={f.max} step={f.step} value={v as number} onChange={(e) => set(f.key, Number(e.target.value))} />}
              {f.type === "select" && <select id={id} value={v as string} onChange={(e) => set(f.key, e.target.value)}>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}
              {f.hint && <div className="muted small">{f.hint}</div>}
            </div>
          );
        })}
        <div aria-live="polite">
          {problem && <div className="alert warn small">{problem}</div>}
          {err && <div className="alert err small">{err.msg} {err.upgrade && <Link href="/pricing">Go unlimited →</Link>}</div>}
        </div>
        <div style={{ borderTop: "1px solid var(--line)", marginTop: 18, paddingTop: 16 }}>
          {signedIn ? (
            <button className="btn" style={{ width: "100%" }} onClick={save} disabled={saving || !!problem || !parts.length}>{saving ? <><span className="spin" /> Saving…</> : "Save and choose colours"}</button>
          ) : (
            <Link className="btn" style={{ width: "100%" }} href={`/login?next=${encodeURIComponent(toolHref(tool, params))}`}>Sign in to save it</Link>
          )}
          <p className="muted small" style={{ margin: "10px 0 0" }}>
            Saving gives you the print files (3MF and STL) and counts as one of your designs for the day.
            {quote && <> Want us to print it? About ${quote.total.toFixed(2)} posted, in one colour.</>}
          </p>
        </div>
      </div>
    </div>
  );
}
