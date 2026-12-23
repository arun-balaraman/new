import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase-server";
import { cleanParams, toolById } from "@/lib/instant/tools";
import Maker from "./Maker";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }): Promise<Metadata> {
  const tool = toolById((await params).tool);
  return tool ? { title: `${tool.name} maker · Filamint`, description: tool.blurb } : {};
}

export default async function ToolPage({ params, searchParams }: { params: Promise<{ tool: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tool = toolById((await params).tool);
  if (!tool) notFound();
  const user = await getUser().catch(() => null);
  return (
    <div className="wrap" style={{ padding: "40px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
        <div><h1 style={{ margin: 0 }}>{tool.name}</h1><p className="muted" style={{ margin: "6px 0 0" }}>{tool.blurb}</p></div>
        <Link href="/make" className="btn ghost sm">← All tools</Link>
      </div>
      <Maker toolId={tool.id} initial={cleanParams(tool, await searchParams)} signedIn={!!user} />
    </div>
  );
}
