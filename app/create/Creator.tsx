"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { postJson } from "@/lib/fetchjson";

type Gen = { id: string; kind: string; prompt: string | null; status: string; created_at: string };

export default function Creator({ initial, outOfFree }: { initial: Gen[]; outOfFree: boolean }) {
  const [gens, setGens] = useState(initial);
  const [tab, setTab] = useState<"image" | "text">("image");
  const [prompt, setPrompt] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ msg: string; upgrade?: boolean } | null>(outOfFree ? { msg: "You've used your 3 free models.", upgrade: true } : null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Poll any in-progress generations.
  useEffect(() => {
    const pending = gens.filter((g) => g.status === "processing" || g.status === "pending");
    if (!pending.length) return;
    const t = setTimeout(async () => {
      const updates = await Promise.all(pending.map(async (g) => {
        const r = await fetch(`/api/generations/${g.id}`); const d = await r.json().catch(() => ({}));
        return { id: g.id, status: d.status ?? g.status };
      }));
      setGens((cur) => cur.map((g) => ({ ...g, status: updates.find((u) => u.id === g.id)?.status ?? g.status })));
    }, 6000);
    return () => clearTimeout(t);
  }, [gens]);

  function pick(f?: File) {
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) return setErr({ msg: "Use a PNG, JPEG or WebP image" });
    if (f.size > 3 * 1024 * 1024) return setErr({ msg: "Image must be under 3 MB" });
    const reader = new FileReader(); reader.onload = () => setImage(String(reader.result)); reader.readAsDataURL(f); setErr(null);
  }

  async function submit() {
    setBusy(true); setErr(null);
    const r = await postJson("/api/generate", tab === "text" ? { kind: "text", prompt } : { kind: "image", image });
    setBusy(false);
    if (!r.ok) return setErr({ msg: r.data.error ?? "Something went wrong", upgrade: r.data.upgrade });
    setGens((g) => [{ id: r.data.id, kind: tab, prompt: tab === "text" ? prompt : "(image)", status: "processing", created_at: new Date().toISOString() }, ...g]);
    setPrompt(""); setImage(null);
  }

  return (
    <div style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", marginTop: 24 }}>
      <div className="card">
        <div className="tabs">
          <button className={tab === "image" ? "on" : ""} onClick={() => setTab("image")}>Photo → 3D</button>
          <button className={tab === "text" ? "on" : ""} onClick={() => setTab("text")}>Text → 3D</button>
        </div>
        {tab === "image" ? (
          <div className="drop" onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
            {image ? <img src={image} alt="Your upload" /> : <><div style={{ fontSize: 36 }}>📷</div><p className="muted">Drop a photo here or click to choose<br /><span className="small">PNG, JPEG or WebP, up to 3 MB. One object, plain background works best.</span></p></>}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </div>
        ) : (
          <>
            <label htmlFor="p">Describe your model</label>
            <textarea id="p" rows={4} maxLength={600} value={prompt} onChange={(e) => setPrompt(e.target.value)}
              placeholder="A chunky low-poly dragon keychain with a loop on its tail" />
            <p className="muted small">Tip: mention the style (low-poly, realistic, cartoon) and anything that helps printing, like a flat base.</p>
          </>
        )}
        {err && <div className="alert warn small">{err.msg} {err.upgrade && <Link href="/pricing">Subscribe for $2 AUD/month →</Link>}</div>}
        <button className="btn" style={{ width: "100%", marginTop: 14 }} onClick={submit}
          disabled={busy || (tab === "image" ? !image : prompt.trim().length < 3)}>
          {busy ? <><span className="spin" /> Starting…</> : "Generate 3D model"}
        </button>
      </div>

      <div className="card">
        <h3>Your models</h3>
        {!gens.length && <p className="muted">Nothing yet. Your first three are free.</p>}
        {gens.map((g) => (
          <div className="row" key={g.id}>
            <div style={{ minWidth: 0 }}>
              <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 260 }}>{g.kind === "image" ? "📷 From photo" : g.prompt}</div>
              <div className="muted small">{new Date(g.created_at).toLocaleString("en-AU")}</div>
            </div>
            {g.status === "succeeded" ? <a className="btn sm" href={`/api/generations/${g.id}/download`}>Download</a>
              : g.status === "failed" ? <span className="badge bad">Failed · not counted</span>
              : <span className="badge"><span className="spin" style={{ width: 10, height: 10 }} /> Building</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
