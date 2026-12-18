"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase-browser";
import { postJson } from "@/lib/fetchjson";
import { stlStats, type MeshStats } from "@/lib/stl";
import { estimateFromMesh, quotePrint, MAX_COLOURS, MAX_PRINT_FILE_MB, MAX_QUANTITY, PETG_COLOURS, PRINT_PRICING } from "@/lib/print-pricing";

export type PrintOrder = {
  id: string; file_name: string; colours: string[]; quantity: number; notes: string | null;
  est_grams: number | null; est_cents: number | null; status: string;
  sliced_grams: number | null; sliced_seconds: number | null; plates: number | null; shop_note: string | null;
  price_cents: number | null; quoted_at: string | null; paid_at: string | null; created_at: string; updated_at: string;
};

const SWATCH: Record<string, string> = {
  Black: "#111", White: "#f4f4f4", Grey: "#8a8f98", Red: "#d33", Blue: "#2f6fe0", Green: "#2a9d55",
  Yellow: "#f2c200", Orange: "#f07a1a", Brown: "#7a4b2a", Transparent: "linear-gradient(135deg,#ffffff22,#ffffff88)",
};
const STATUS: Record<string, [string, string]> = {
  quoting: ["Slicing your model", ""], review: ["We're checking your file", ""], quoted: ["Quote ready", "ok"],
  paid: ["Paid · in the print queue", "ok"], printing: ["Printing", "ok"], ready: ["Printed · ready", "ok"],
  shipped: ["Sent", "ok"], cancelled: ["Cancelled", "bad"],
};
const BED_MM = 256; // Bambu Lab X1/P1/P2 series build plate
const aud = (c: number) => `$${(c / 100).toFixed(2)}`;
const hours = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export default function PrintOrders({ initial, hasIdeas = false }: { initial: PrintOrder[]; hasIdeas?: boolean }) {
  const [orders, setOrders] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [mesh, setMesh] = useState<MeshStats | null>(null);
  const [colours, setColours] = useState<string[]>(["Black"]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Refresh orders that are waiting on the slicer.
  useEffect(() => {
    const waiting = orders.filter((o) => o.status === "quoting" || o.status === "paid" || o.status === "printing");
    if (!waiting.length) return;
    const t = setTimeout(async () => {
      const fresh = await Promise.all(waiting.map(async (o) => {
        const r = await fetch(`/api/print/orders/${o.id}`); return r.ok ? (await r.json()) as PrintOrder : null;
      }));
      const byId = new Map(fresh.filter(Boolean).map((o) => [o!.id, o!]));
      setOrders((cur) => cur.map((o) => byId.get(o.id) ?? o));
    }, 20000);
    return () => clearTimeout(t);
  }, [orders]);

  async function pick(f: File | null) {
    setErr(null); setMesh(null); setFile(f);
    if (!f) return;
    const ext = f.name.split(".").pop()?.toLowerCase();
    if (!["stl", "3mf", "obj"].includes(ext ?? "")) { setErr("Please choose an STL, 3MF or OBJ file."); setFile(null); return; }
    if (f.size > MAX_PRINT_FILE_MB * 1024 * 1024) { setErr(`Files can be up to ${MAX_PRINT_FILE_MB} MB.`); setFile(null); return; }
    if (ext === "stl") setMesh(stlStats(await f.arrayBuffer()));
  }

  const est = mesh ? estimateFromMesh(mesh.volume, mesh.area) : null;
  const estQuote = est ? quotePrint(est.grams, est.seconds, quantity, colours.length) : null;
  const tooBig = mesh ? mesh.size.some((s) => s > BED_MM) : false;

  function toggle(c: string) {
    setColours((cur) => cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : cur.length < MAX_COLOURS ? [...cur, c] : cur);
  }

  async function submit() {
    if (!file) return;
    setBusy("new"); setErr(null);
    try {
      const u = await postJson("/api/print/upload-url", { filename: file.name, bytes: file.size });
      if (!u.ok) throw new Error(u.data.error ?? "Upload refused");
      const { error } = await browserClient().storage.from(u.data.bucket).uploadToSignedUrl(u.data.path, u.data.token, file);
      if (error) throw new Error("Upload failed. Please try again.");
      const r = await postJson("/api/print/orders", {
        path: u.data.path, fileName: file.name, bytes: file.size, colours, quantity, notes,
        volume: mesh?.volume, area: mesh?.area,
      });
      if (!r.ok) throw new Error(r.data.error ?? "Could not place the order");
      const now = new Date().toISOString();
      setOrders((cur) => [{
        id: r.data.id, file_name: file.name, colours, quantity, notes: notes || null,
        est_grams: est ? Math.round(est.grams * 100) / 100 : null, est_cents: estQuote?.total_cents ?? null, status: "quoting",
        sliced_grams: null, sliced_seconds: null, plates: null, shop_note: null, price_cents: null,
        quoted_at: null, paid_at: null, created_at: now, updated_at: now,
      }, ...cur]);
      setFile(null); setMesh(null); setNotes(""); setQuantity(1);
    } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  }

  async function pay(id: string) {
    setBusy(id); setErr(null);
    const r = await postJson(`/api/print/orders/${id}/checkout`);
    if (r.ok && r.data.url) { window.location.href = r.data.url; return; }
    setErr(r.data.error ?? "Could not start checkout"); setBusy(null);
  }

  async function cancel(id: string) {
    setBusy(id); setErr(null);
    const res = await fetch(`/api/print/orders/${id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    if (res.ok) setOrders((cur) => cur.map((o) => o.id === id ? { ...o, status: "cancelled" } : o));
    else setErr(d.error ?? "Could not cancel");
    setBusy(null);
  }

  return (
    <div style={{ display: "grid", gap: 24 }}>
      {orders.length === 0 && (
        <div className="card">
          <p style={{ marginTop: 0 }}>No prints yet. Open a finished design on Your ideas, pick colours and press Send to print.</p>
          <Link href="/ideas" className="btn sm">Go to your ideas</Link>
        </div>
      )}
      {orders.length > 0 && <h2 style={{ margin: 0 }}>Your print orders</h2>}
      {orders.map((o) => {
        const [label, tone] = STATUS[o.status] ?? [o.status, ""];
        return (
          <div className="card" key={o.id}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "start" }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3 style={{ overflowWrap: "anywhere" }}>{o.file_name}</h3>
                <div className="muted small">{o.quantity} × PETG in {o.colours.join(", ")} · ordered {new Date(o.created_at).toLocaleString("en-AU")}</div>
              </div>
              <span className={`badge ${tone}`}>{o.status === "quoting" && <span className="spin" style={{ width: 10, height: 10, marginRight: 6 }} />}{label}</span>
            </div>
            {o.notes && <p className="small" style={{ overflowWrap: "anywhere" }}>Your notes: {o.notes}</p>}
            {o.status === "quoting" && o.est_cents && <p className="muted small">Rough estimate {aud(o.est_cents)}. Your exact quote appears here once it&apos;s sliced.</p>}
            {o.price_cents && o.sliced_grams && o.sliced_seconds && (
              <div className="row" style={{ borderBottom: 0, paddingBottom: 0 }}>
                <div className="small">{Math.round(o.sliced_grams)} g of PETG and {hours(o.sliced_seconds)} of printing per copy{o.plates && o.plates > 1 ? ` (${o.plates} plates)` : ""} · includes ${PRINT_PRICING.postage.toFixed(2)} postage</div>
                <div style={{ fontSize: 26, fontWeight: 800 }}>{aud(o.price_cents)}</div>
              </div>
            )}
            {o.shop_note && <div className="alert ok small">Note from us: {o.shop_note}</div>}
            <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
              {o.status === "quoted" && <button className="btn sm" disabled={busy !== null} onClick={() => pay(o.id)}>{busy === o.id ? <><span className="spin" /> Opening checkout…</> : `Accept and pay ${aud(o.price_cents ?? 0)}`}</button>}
              {["quoting", "review", "quoted"].includes(o.status) && <button className="btn ghost sm" disabled={busy !== null} onClick={() => cancel(o.id)}>Cancel</button>}
            </div>
          </div>
        );
      })}
      <details open={orders.length === 0 && !hasIdeas}>
        <summary style={{ cursor: "pointer", fontWeight: 650, marginBottom: 12 }}>Have your own 3D file? Upload it for a quote</summary>
      <div className="card">
        <p className="muted small" style={{ marginTop: 0 }}>Made it yourself or found it online? Send us the file and we&apos;ll quote it the same way.</p>
        <label className="drop" style={{ display: "block" }}>
          <input type="file" accept=".stl,.3mf,.obj" style={{ display: "none" }} onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          {file ? <><strong style={{ overflowWrap: "anywhere" }}>{file.name}</strong><div className="muted small">{(file.size / 1024 / 1024).toFixed(1)} MB · click to choose another</div></>
            : <><strong>Choose your 3D model</strong><div className="muted small">STL, 3MF or OBJ, up to {MAX_PRINT_FILE_MB} MB</div></>}
        </label>
        {mesh && (
          <p className="muted small">Size {mesh.size.map((s) => s.toFixed(0)).join(" × ")} mm · {(mesh.volume / 1000).toFixed(1)} cm³</p>
        )}
        {tooBig && <div className="alert warn small">This model is bigger than our {BED_MM} mm build plate. We can split it or scale it down; tell us in the notes.</div>}

        <h3 style={{ marginTop: 20 }}>Colours <span className="muted small">(PETG, pick up to {MAX_COLOURS})</span></h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {PETG_COLOURS.map((c) => {
            const on = colours.includes(c);
            return (
              <button key={c} type="button" onClick={() => toggle(c)} aria-pressed={on} className="btn ghost sm"
                style={{ borderColor: on ? "var(--mint)" : undefined, background: on ? "rgba(62,230,176,.1)" : undefined }}>
                <span style={{ width: 14, height: 14, borderRadius: 99, background: SWATCH[c], border: "1px solid #ffffff44", display: "inline-block" }} />{c}
              </button>
            );
          })}
        </div>
        {colours.length > 1 && <p className="muted small">Each extra colour adds ${PRINT_PRICING.extraColourFee.toFixed(2)} for filament swaps. Say which part goes in which colour below, or upload a coloured 3MF.</p>}

        <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 16, marginTop: 16 }}>
          <div>
            <label htmlFor="qty" className="small">How many</label>
            <input id="qty" type="number" min={1} max={MAX_QUANTITY} value={quantity}
              onChange={(e) => setQuantity(Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(Number(e.target.value)) || 1)))} />
          </div>
          <div>
            <label htmlFor="notes" className="small">Notes (optional)</label>
            <textarea id="notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. lid in white, base in black; needs to be strong; scale to 120 mm tall" />
          </div>
        </div>

        {estQuote && (
          <div className="alert ok small">Rough estimate: about <strong>{aud(estQuote.total_cents)}</strong> including ${PRINT_PRICING.postage.toFixed(2)} postage for {quantity} ({Math.round(estQuote.grams_each)} g each, ~{hours(est!.seconds)} each). Your real quote comes from slicing, usually within the hour while our printer PC is on.</div>
        )}
        {file && !mesh && <p className="muted small">We&apos;ll price this file once it&apos;s sliced.</p>}
        {err && <div className="alert err small">{err}</div>}
        <button className="btn" style={{ width: "100%", marginTop: 14 }} disabled={!file || busy !== null} onClick={submit}>
          {busy === "new" ? <><span className="spin" /> Uploading…</> : "Upload and get my quote"}
        </button>
        <p className="muted small" style={{ marginBottom: 0 }}>Prices in AUD. Printing starts at ${PRINT_PRICING.minimumOrder.toFixed(2)}, plus ${PRINT_PRICING.postage.toFixed(2)} flat postage anywhere in Australia. You only pay after you see the quote.</p>
      </div>

      </details>
    </div>
  );
}
