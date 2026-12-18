"use client";
import { useState } from "react";
import { browserClient } from "@/lib/supabase-browser";
import { postJson } from "@/lib/fetchjson";

type P = { id: string; title: string; price_cents: number; published: boolean };

async function upload(kind: "file" | "preview", f: File) {
  const r = await postJson("/api/admin/upload-url", { kind, filename: f.name });
  if (!r.ok) throw new Error(r.data.error ?? "Upload refused");
  const { error } = await browserClient().storage.from(r.data.bucket).uploadToSignedUrl(r.data.path, r.data.token, f);
  if (error) throw new Error(error.message);
  return r.data.path as string;
}

export default function AdminPanel({ products }: { products: P[] }) {
  const [items, setItems] = useState(products);
  const [title, setTitle] = useState(""); const [desc, setDesc] = useState(""); const [price, setPrice] = useState("2.00");
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ t: "ok" | "err"; m: string } | null>(null); const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!file) return; setBusy(true); setMsg(null);
    try {
      const filePath = await upload("file", file);
      const previewPath = preview ? await upload("preview", preview) : null;
      const r = await postJson("/api/admin/products", { title, description: desc, priceAud: Number(price), filePath, previewPath });
      if (!r.ok) throw new Error(r.data.error);
      setItems([{ id: r.data.id, title, price_cents: Math.round(Number(price) * 100), published: true }, ...items]);
      setTitle(""); setDesc(""); setFile(null); setPreview(null); (e.target as HTMLFormElement).reset();
      setMsg({ t: "ok", m: "Published to the store." });
    } catch (x) { setMsg({ t: "err", m: (x as Error).message }); }
    setBusy(false);
  }

  async function toggle(p: P) {
    const res = await fetch("/api/admin/products", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id, published: !p.published }) });
    if (res.ok) setItems(items.map((i) => (i.id === p.id ? { ...i, published: !i.published } : i)));
  }

  return (
    <div style={{ display: "grid", gap: 24, gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))" }}>
      <form className="card" onSubmit={save}>
        <h3>Add a print file</h3>
        <label>Title</label><input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        <label>Description</label><textarea rows={3} maxLength={2000} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Size, print settings, supports needed…" />
        <label>Price (AUD)</label><input type="number" step="0.01" min="0.5" value={price} onChange={(e) => setPrice(e.target.value)} />
        <label>Print file (.stl, .3mf, .obj, .step or .zip)</label><input type="file" required accept=".stl,.3mf,.obj,.step,.zip" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <label>Preview image (optional)</label><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setPreview(e.target.files?.[0] ?? null)} />
        <button className="btn" style={{ marginTop: 16, width: "100%" }} disabled={busy || !file}>{busy ? <span className="spin" /> : null} Upload and publish</button>
        {msg && <div className={`alert ${msg.t} small`}>{msg.m}</div>}
      </form>
      <div className="card">
        <h3>Store files</h3>
        {!items.length && <p className="muted">No files yet.</p>}
        {items.map((p) => (
          <div className="row" key={p.id}>
            <span>{p.title} <span className="muted small">${(p.price_cents / 100).toFixed(2)}</span></span>
            <button className="btn ghost sm" onClick={() => toggle(p)}>{p.published ? "Unpublish" : "Publish"}</button>
          </div>
        ))}
      </div>
    </div>
  );
}
