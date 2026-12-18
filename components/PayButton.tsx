"use client";
import { useState } from "react";
import { postJson } from "@/lib/fetchjson";

export default function PayButton({ endpoint, body, label, className = "btn" }: { endpoint: string; body?: unknown; label: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button className={className} disabled={busy} onClick={async () => {
        setBusy(true); setErr("");
        const r = await postJson(endpoint, body);
        if (r.status === 401) { location.href = "/login?next=" + encodeURIComponent(location.pathname); return; }
        if (r.ok && typeof r.data.url === "string" && r.data.url.startsWith("https://")) { location.href = r.data.url; return; }
        setErr(r.data.error ?? "Something went wrong"); setBusy(false);
      }}>{busy ? <span className="spin" /> : null}{label}</button>
      {err && <div className="alert err small">{err}</div>}
    </>
  );
}
