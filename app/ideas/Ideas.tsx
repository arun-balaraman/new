"use client";
import { useEffect, useState } from "react";
import { postJson } from "@/lib/fetchjson";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Banner } from "@astryxdesign/core/Banner";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import DownloadButton from "@/components/DownloadButton";

type Rev = { id: string; revision: number | null; prompt: string | null; status: string; created_at: string };
export type DesignRequest = {
  id: string; title: string; latest_prompt: string; revision_count: number;
  designer_status: string; designer_note: string | null; updated_at: string; generations: Rev[];
};
type Err = { msg: string; upgrade?: boolean } | null;

const DESIGNER_LABEL: Record<string, string> = { new: "Sent to our designers", in_progress: "Designer working on it", done: "Designer finished" };
const busyStatus = (s: string) => s === "processing" || s === "pending";
// Only AI generations ("processing") finish within minutes; queued ideas ("pending") wait for a designer.
const pollStatus = (s: string) => s === "processing";

function Status({ g }: { g: Rev }) {
  if (g.status === "succeeded") return <DownloadButton href={`/api/generations/${g.id}/download`} />;
  if (g.status === "failed") return <Badge variant="error" label="Failed · not counted" />;
  if (g.status === "pending") return <Badge variant="info" label="In the design queue" />;
  return <Badge icon={<Spinner size="sm" shade="inherit" />} label="Designing" />;
}

export default function Ideas({ initial, outOfFree }: { initial: DesignRequest[]; outOfFree: boolean }) {
  const [reqs, setReqs] = useState(initial);
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState<string | null>(null); // "new" or a request id
  const [err, setErr] = useState<Err>(outOfFree ? { msg: "You've used today's free changes. They reset at midnight.", upgrade: true } : null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  // Poll revisions that are still being designed.
  useEffect(() => {
    const pending = reqs.flatMap((r) => r.generations).filter((g) => pollStatus(g.status));
    if (!pending.length) return;
    const t = setTimeout(async () => {
      const updates = new Map<string, string>();
      await Promise.all(pending.map(async (g) => {
        const r = await fetch(`/api/generations/${g.id}`); const d = await r.json().catch(() => ({}));
        if (d.status) updates.set(g.id, d.status);
      }));
      setReqs((cur) => cur.map((r) => ({ ...r, generations: r.generations.map((g) => ({ ...g, status: updates.get(g.id) ?? g.status })) })));
    }, 6000);
    return () => clearTimeout(t);
  }, [reqs]);

  async function send(prompt: string, requestId?: string) {
    setBusy(requestId ?? "new"); setErr(null);
    const r = await postJson("/api/generate", { kind: "text", prompt, requestId });
    setBusy(null);
    if (!r.ok) { setErr({ msg: r.data.error ?? "Something went wrong", upgrade: r.data.upgrade }); return false; }
    const now = new Date().toISOString();
    const rev: Rev = { id: r.data.id, revision: r.data.revision, prompt, status: r.data.status ?? "processing", created_at: now };
    setReqs((cur) => {
      const existing = cur.find((x) => x.id === r.data.requestId);
      const updated: DesignRequest = existing
        ? { ...existing, latest_prompt: prompt, revision_count: r.data.revision, designer_status: "new", updated_at: now, generations: [rev, ...existing.generations] }
        : { id: r.data.requestId, title: prompt.slice(0, 80), latest_prompt: prompt, revision_count: 1, designer_status: "new", designer_note: null, updated_at: now, generations: [rev] };
      return [updated, ...cur.filter((x) => x.id !== updated.id)];
    });
    return true;
  }

  return (
    <VStack gap={5}>
      <Card padding={6} elevation="low">
        <VStack gap={4}>
          <TextArea label="What should we design?" rows={4} maxLength={600} value={idea} onChange={(v) => setIdea(v)}
            placeholder="A wall hook shaped like a sleeping cat, flat back, two screw holes"
            description="Mention the style (low-poly, realistic, cartoon), rough size, and anything that helps printing, like a flat base." />
          <Text type="supporting" color="secondary">Each idea is saved here so you can come back and change it. Our designer works through new ideas every day, and your file appears here when it&apos;s ready.</Text>
          {err && <Banner status="warning" title={err.msg} endContent={err.upgrade ? <Button href="/pricing" label="Go unlimited" size="sm" variant="primary" /> : undefined} />}
          <Button label={busy === "new" ? "Starting…" : "Design it"} variant="primary" size="lg" width="100%" isLoading={busy === "new"}
            isDisabled={(busy !== null && busy !== "new") || idea.trim().length < 3}
            onClick={async () => { if (await send(idea.trim())) setIdea(""); }} />
        </VStack>
      </Card>

      {!reqs.length && <Text color="secondary" justify="center" display="block">Your ideas will appear here.</Text>}
      {reqs.map((r) => {
        const latest = r.generations[0];
        const older = r.generations.slice(1);
        return (
          <Card padding={5} key={r.id}>
            <VStack gap={4}>
              <HStack gap={3} hAlign="between" vAlign="start" wrap="wrap">
                <VStack gap={2} style={{ minWidth: 0, flex: 1 }}>
                  <Heading level={3} wordBreak="break-word">{r.title}</Heading>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Badge variant={r.designer_status === "done" ? "success" : "neutral"} label={DESIGNER_LABEL[r.designer_status] ?? r.designer_status} />
                    <Text type="supporting" color="secondary">Version {r.revision_count} · updated {new Date(r.updated_at).toLocaleString("en-AU")}</Text>
                  </HStack>
                </VStack>
                {latest && <Status g={latest} />}
              </HStack>
              {r.designer_note && <Banner status="success" title={`Note from our designer: ${r.designer_note}`} />}

              {editing?.id === r.id ? (
                <VStack gap={3}>
                  <TextArea label="Edit the description" description="Your new version is designed from this text." rows={4} maxLength={600}
                    value={editing.text} onChange={(v) => setEditing({ id: r.id, text: v })} />
                  <HStack gap={2}>
                    <Button label="Make this change" variant="primary" size="sm" isLoading={busy === r.id}
                      isDisabled={(busy !== null && busy !== r.id) || editing.text.trim().length < 3}
                      onClick={async () => { if (await send(editing.text.trim(), r.id)) setEditing(null); }} />
                    <Button label="Cancel" variant="ghost" size="sm" onClick={() => setEditing(null)} />
                  </HStack>
                </VStack>
              ) : (
                <HStack gap={2}>
                  <Button label="Change this design" size="sm" isDisabled={busy !== null || (!!latest && busyStatus(latest.status))}
                    onClick={() => setEditing({ id: r.id, text: r.latest_prompt })} />
                </HStack>
              )}

              {older.length > 0 && (
                <Collapsible defaultIsOpen={false} trigger={<Text type="supporting" color="secondary">Earlier versions ({older.length})</Text>}>
                  <List hasDividers edge="flush">
                    {older.map((g) => (
                      <Item key={g.id} label={`v${g.revision}: ${g.prompt}`} description={new Date(g.created_at).toLocaleString("en-AU")} endContent={<Status g={g} />} />
                    ))}
                  </List>
                </Collapsible>
              )}
            </VStack>
          </Card>
        );
      })}
    </VStack>
  );
}
