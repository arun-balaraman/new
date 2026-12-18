import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser, userClient } from "@/lib/supabase-server";
import { UUID_RE } from "@/lib/security";
import DesignStudio from "./DesignStudio";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your design · Filamint" };

type Gen = { id: string; revision: number | null; status: string };

export default async function DesignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params;
  const { v } = await searchParams;
  if (!UUID_RE.test(id)) notFound();
  const user = await getUser();
  if (!user) redirect(`/login?next=/ideas/${id}`);

  // RLS: only the customer's own idea comes back.
  const { data: req } = await (await userClient()).from("design_requests")
    .select("id,title,designer_note,generations(id,revision,status)").eq("id", id).maybeSingle();
  if (!req) notFound();
  const gens = ([...(req.generations ?? [])] as Gen[]).sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0));
  const ready = gens.filter((g) => g.status === "succeeded");
  const gen = (v ? ready.find((g) => String(g.revision) === v) : undefined) ?? ready[0];
  const newer = gen && gens[0] && gens[0].id !== gen.id && gens[0].status !== "failed";

  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
        <div style={{ minWidth: 0 }}>
          <div className="muted small">Your idea{gen ? ` · version ${gen.revision}` : ""}</div>
          <h1 style={{ margin: "4px 0 0", overflowWrap: "anywhere" }}>{req.title}</h1>
        </div>
        <Link href="/ideas" className="btn ghost sm">← Your ideas</Link>
      </div>
      {req.designer_note && <div className="alert ok small">Note from our designer: {req.designer_note}</div>}
      {newer && <div className="alert warn small">A newer version of this idea is being designed. This is the last finished one.</div>}
      {gen ? <DesignStudio generationId={gen.id} title={req.title} revision={gen.revision ?? 1} /> : (
        <div className="card">
          <p style={{ marginTop: 0 }}>Your design isn&apos;t ready yet. The countdown on Your ideas shows when to expect it.</p>
          <Link href="/ideas" className="btn">See the countdown</Link>
        </div>
      )}
    </div>
  );
}
