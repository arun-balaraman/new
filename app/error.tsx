"use client";
import Link from "next/link";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="wrap" style={{ padding: "60px 20px", maxWidth: 640 }}>
      <h1>Something went wrong</h1>
      <p className="muted">This page couldn&apos;t load. Please try again in a moment.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button className="btn" onClick={reset}>Try again</button>
        <Link className="btn ghost" href="/">Home</Link>
      </div>
      <p className="muted small" style={{ marginTop: 24 }}>
        Site owner: open <a href="/api/health">/api/health</a> to see which setup step is missing.
        {error.digest ? ` Error code ${error.digest} (search for it in Vercel → Logs).` : ""}
      </p>
    </div>
  );
}
