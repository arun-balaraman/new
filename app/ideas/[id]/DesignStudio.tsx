"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { browserClient } from "@/lib/supabase-browser";
import { postJson } from "@/lib/fetchjson";
import { loadDesign, type LoadedDesign } from "@/lib/design-file";
import { estimateFromMesh, quotePrint, MAX_COLOURS, MAX_PRINT_FILE_MB, MAX_QUANTITY, PETG_COLOURS, PETG_HEX, PRINT_PRICING } from "@/lib/print-pricing";

const PrintPreview = dynamic(() => import("@/components/PrintPreview"), {
  ssr: false, loading: () => <div className="stage" style={{ aspectRatio: "4/3" }} />,
});

const BED_MM = 256;
const DEFAULTS = ["Green", "White", "Red", "Yellow"]; // what's loaded in the AMS most days
const aud = (n: number) => `$${n.toFixed(2)}`;
const hours = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export default function DesignStudio({ generationId, title, revision }: { generationId: string; title: string; revision: number }) {
  const [design, setDesign] = useState<LoadedDesign | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [partColours, setPartColours] = useState<string[]>(["Green"]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch(`/api/generations/${generationId}/file`);
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.url) throw new Error(d.error ?? "Could not open your design");
        const f = await fetch(d.url);
        if (!f.ok) throw new Error("Could not download your design");
        const loaded = loadDesign(new Uint8Array(await f.arrayBuffer()), d.ext);
        if (!live) return;
        setDesign(loaded);
        if (loaded.parts.length) setPartColours(loaded.parts.map((_, i) => DEFAULTS[i % DEFAULTS.length]));
        if (!loaded.parts.length && !loaded.printable) setLoadErr("We couldn't find a printable model in this design. Download it to have a look, or ask our designer for a change.");
      } catch (e) { if (live) setLoadErr((e as Error).message); }
    })();
    return () => { live = false; };
  }, [generationId]);

  const parts = design?.parts ?? [];
  const distinct = useMemo(() => [...new Set(partColours)], [partColours]);
  const hex = useMemo(() => partColours.map((c) => PETG_HEX[c]), [partColours]);
  const clear = useMemo(() => partColours.map((c) => c === "Transparent"), [partColours]);
  const est = design?.stats ? estimateFromMesh(design.stats.volume, design.stats.area) : null;
  const quote = est ? quotePrint(est.grams, est.seconds, quantity, distinct.length) : null;
  const tooBig = design?.stats ? design.stats.size.some((s) => s > BED_MM) : false;
  const tooMany = distinct.length > MAX_COLOURS;
  const fileMb = design?.printable ? design.printable.bytes.byteLength / 1024 / 1024 : 0;
  const pickers = parts.length ? parts.map((p) => p.name) : ["Colour"];

  async function sendToPrint() {
    if (!design?.printable) return;
    setBusy(true); setErr(null);
    try {
      const { bytes, ext } = design.printable;
      const u = await postJson("/api/print/upload-url", { filename: `design.${ext}`, bytes: bytes.byteLength });
      if (!u.ok) throw new Error(u.data.error ?? "Upload refused");
      const blob = new Blob([bytes as BlobPart], { type: "application/octet-stream" });
      const { error } = await browserClient().storage.from(u.data.bucket).uploadToSignedUrl(u.data.path, u.data.token, blob);
      if (error) throw new Error("Upload failed. Please try again.");
      const partNote = parts.length > 1 ? `Part colours: ${parts.map((p, i) => `${p.name} in ${partColours[i]}`).join("; ")}.` : "";
      const r = await postJson("/api/print/orders", {
        path: u.data.path, fileName: `${title} v${revision}.${ext}`.slice(0, 200), bytes: bytes.byteLength,
        colours: distinct, quantity,
        notes: [`From your idea "${title}", version ${revision}.`, partNote, notes.trim()].filter(Boolean).join(" ").slice(0, 1000),
        volume: design.stats?.volume, area: design.stats?.area,
      });
      if (!r.ok) throw new Error(r.data.error ?? "Could not send it to print");
      setSent(true);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  return (
    <div className="studio">
      <div>
        {loadErr && <div className="alert warn">{loadErr}</div>}
        {!design && !loadErr && <div className="stage" style={{ aspectRatio: "4/3", display: "grid", placeItems: "center" }}><span className="muted small"><span className="spin" /> Loading your design…</span></div>}
        {parts.length > 0 && <PrintPreview parts={parts} colours={hex} transparent={clear} printSeconds={est?.seconds} />}
        {design && !parts.length && design.printable && (
          <div className="alert ok small">This file can&apos;t be shown in 3D here, but it&apos;s ready to print. Download it to look at it in your own slicer, or send it straight to print.</div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <span className="muted small">
            {design?.stats ? <>{design.stats.size.map((s) => s.toFixed(0)).join(" × ")} mm · {(design.stats.volume / 1000).toFixed(1)} cm³{design.laidOut ? ` · ${parts.length} parts laid out the way we'll print them` : ""}</> : "Drag to turn the model."}
          </span>
          <a className="btn ghost sm" href={`/api/generations/${generationId}/download`}>Download the files</a>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 4 }}>Choose your print</h3>
        <p className="muted small" style={{ marginTop: 0 }}>PETG on our Bambu Lab printer. Pick colours and watch them change on the model.</p>

        {pickers.map((name, i) => (
          <div key={i}>
            <label htmlFor={`c-${i}`}><span className="swatch" style={{ background: PETG_HEX[partColours[i] ?? "Green"] }} />{name}</label>
            <select id={`c-${i}`} value={partColours[i] ?? "Green"}
              onChange={(e) => { const v = e.target.value; setPartColours((cur) => pickers.map((_, k) => (k === i ? v : cur[k] ?? "Green"))); }}>
              {PETG_COLOURS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        ))}
        {parts.length > 1 && <p className="muted small" style={{ margin: "8px 0 0" }}>Up to {MAX_COLOURS} colours. Each extra colour adds {aud(PRINT_PRICING.extraColourFee)} for filament swaps.</p>}
        {tooMany && <div className="alert err small">Pick {MAX_COLOURS} colours or fewer. Our printer holds {MAX_COLOURS} spools at once.</div>}

        <label htmlFor="qty">How many</label>
        <input id="qty" type="number" min={1} max={MAX_QUANTITY} value={quantity}
          onChange={(e) => setQuantity(Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(+e.target.value) || 1)))} />
        <label htmlFor="notes">Notes <span className="muted small">(optional)</span></label>
        <textarea id="notes" rows={2} maxLength={600} value={notes} onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. make it 20% bigger, needs to be strong, it's a gift" />
        {tooBig && <div className="alert warn small">This is bigger than our {BED_MM} mm build plate. We&apos;ll split it or scale it down and check with you first.</div>}

        <div style={{ borderTop: "1px solid var(--line)", marginTop: 18, paddingTop: 16 }}>
          {quote ? (
            <>
              <div className="price">about {aud(quote.total)} <small>estimate</small></div>
              <div className="lines" style={{ margin: "10px 0" }}>
                <div><span>Filament</span><span>{quantity} × ~{Math.round(quote.grams_each)} g PETG</span></div>
                <div><span>Print time</span><span>~{hours(est!.seconds)} each</span></div>
                <div><span>Colours</span><span>{distinct.join(", ")}</span></div>
                <div><span>Postage</span><span>{aud(PRINT_PRICING.postage)}</span></div>
              </div>
              <p className="muted small" style={{ margin: 0 }}>Your exact quote comes from slicing, and you only pay after you see it.</p>
            </>
          ) : design && <p className="muted small" style={{ margin: 0 }}>We&apos;ll price this once it&apos;s sliced, usually within the hour. You only pay after you see the quote.</p>}
        </div>

        {err && <div className="alert err small">{err}</div>}
        {fileMb > MAX_PRINT_FILE_MB && <div className="alert warn small">This design is too big to send from here. Reply to our designer&apos;s note and we&apos;ll set it up for you.</div>}
        {sent ? (
          <div className="alert ok">Sent to print! We&apos;re slicing it now for your exact quote. <Link href="/print">Track it on Your prints →</Link></div>
        ) : (
          <button className="btn" style={{ width: "100%", marginTop: 16 }} onClick={sendToPrint}
            disabled={!design?.printable || busy || tooMany || fileMb > MAX_PRINT_FILE_MB}>
            {busy ? <><span className="spin" /> Sending…</> : "Send to print"}
          </button>
        )}
        <p className="muted small" style={{ margin: "10px 0 0" }}>Printing starts at {aud(PRINT_PRICING.minimumOrder)}, plus {aud(PRINT_PRICING.postage)} flat postage anywhere in Australia.</p>
      </div>
    </div>
  );
}
