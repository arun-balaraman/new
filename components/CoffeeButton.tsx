"use client";
import { useState } from "react";
import { postJson } from "@/lib/fetchjson";

/** "Buy us a coffee" tip jar. Links to an external tip page if one is set, otherwise opens Stripe Checkout. */
export default function CoffeeButton({ externalUrl, amounts }: { externalUrl: string; amounts: readonly number[] }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  if (externalUrl) return <a className="btn ghost sm" href={externalUrl} target="_blank" rel="noopener noreferrer">☕ Buy us a coffee</a>;
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span>☕ Buy us a coffee:</span>
      {amounts.map((c) => (
        <button key={c} className="btn ghost sm" disabled={busy !== null} onClick={async () => {
          setBusy(c); setErr("");
          const r = await postJson("/api/checkout/tip", { cents: c });
          if (r.ok && typeof r.data.url === "string" && r.data.url.startsWith("https://")) { location.href = r.data.url; return; }
          setErr(r.data.error ?? "Something went wrong"); setBusy(null);
        }}>{busy === c ? <span className="spin" /> : null}${(c / 100).toFixed(0)}</button>
      ))}
      {err && <div className="alert err small">{err}</div>}
    </div>
  );
}
