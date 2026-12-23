"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { matchIdea, toolHref } from "@/lib/instant/match";

/** "What do you want to make?" Points to a tool that can make it now, or on to the designer. */
export default function IdeaMatch() {
  const [idea, setIdea] = useState("");
  const match = useMemo(() => (idea.trim().length > 2 ? matchIdea(idea) : null), [idea]);
  const custom = `/ideas?idea=${encodeURIComponent(idea.trim())}`;
  return (
    <div className="card">
      <label htmlFor="make-idea" style={{ marginTop: 0 }}>What do you want to make?</label>
      <input id="make-idea" value={idea} maxLength={600} onChange={(e) => setIdea(e.target.value)} placeholder="Name sign for Lily, 18 cm wide" autoComplete="off" />
      <div aria-live="polite" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", minHeight: 44, marginTop: 14 }}>
        {match ? (
          <>
            <Link className="btn" href={toolHref(match.tool, match.params)}>Make this {match.tool.name.toLowerCase()} now</Link>
            <Link className="btn ghost" href={custom}>Ask our designer instead</Link>
            {!match.exact && <span className="muted small">For a special shape or character, our designer is the better choice.</span>}
          </>
        ) : idea.trim().length > 2 ? (
          <><span className="muted small">No instant tool for that yet, so our designer will make it for you.</span><Link className="btn sm" href={custom}>Send it to our designer</Link></>
        ) : <span className="muted small">Type an idea, or pick a tool below.</span>}
      </div>
    </div>
  );
}
