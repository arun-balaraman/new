"use client";
import { useEffect, useMemo, useState } from "react";
import { postJson } from "@/lib/fetchjson";
import { matchIdea, toolHref } from "@/lib/instant/match";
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
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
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
const pollStatus = busyStatus;

function Status({ g, requestId }: { g: Rev; requestId: string }) {
  if (g.status === "succeeded") return (
    <HStack gap={2} wrap="wrap">
      <Button href={`/ideas/${requestId}?v=${g.revision}`} label="View and print" variant="primary" size="sm" />
      <DownloadButton href={`/api/generations/${g.id}/download`} variant="secondary" />
    </HStack>
  );
  if (g.status === "failed") return <Badge variant="error" label="Failed · not counted" />;
  if (g.status === "pending") return <Badge variant="info" label="Being designed" />;
  return <Badge icon={<Spinner size="sm" shade="inherit" />} label="Designing" />;
}

const two = (n: number) => String(n).padStart(2, "0");
function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** Counts down to when a new design is usually ready. The card flips to "View and print" by itself when it lands. */
function Countdown({ since, etaMinutes, working }: { since: string; etaMinutes: number; working: boolean }) {
  const start = new Date(since).getTime(), total = etaMinutes * 60_000;
  // Starts from `since` so the server and browser render the same thing, then ticks every second.
  const [now, setNow] = useState(start);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = start + total - now, late = left <= 0;
  const pct = Math.min(100, Math.max(0, ((now - start) / total) * 100));
  return (
    <Card variant="muted" padding={4}>
      <VStack gap={2} role="status">
        <HStack gap={3} hAlign="between" vAlign="center" wrap="wrap">
          <Text weight="semibold">{late ? "Almost there" : working ? "Our designer is on it" : "Your design is on its way"}</Text>
          <Text type="display-3" color="accent" hasTabularNumbers aria-live="off">{late ? "any minute" : clock(left)}</Text>
        </HStack>
        <ProgressBar label="Time until your design is ready" isLabelHidden value={late ? 100 : pct} isIndeterminate={late} />
        <Text type="supporting" color="secondary">
          {late
            ? "This one is taking a little longer than usual. Keep this page open: it updates by itself, and your design stays saved here."
            : `Usually ready within ${etaMinutes} minutes. When the timer finishes you can watch it print in 3D, pick colours and send it to our printer.`}
        </Text>
      </VStack>
    </Card>
  );
}

export default function Ideas({ initial, outOfFree, etaMinutes, draft = "" }: { initial: DesignRequest[]; outOfFree: boolean; etaMinutes: number; draft?: string }) {
  const [reqs, setReqs] = useState(initial);
  const [idea, setIdea] = useState(draft);
  const instant = useMemo(() => (idea.trim().length > 2 ? matchIdea(idea) : null), [idea]);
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
      setReqs((cur) => cur.map((r) => ({
        ...r,
        designer_status: r.generations.some((g) => updates.get(g.id) === "succeeded") ? "done" : r.designer_status,
        generations: r.generations.map((g) => ({ ...g, status: updates.get(g.id) ?? g.status })),
      })));
    }, pending.some((g) => g.status === "processing") ? 6000 : 20000);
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
          <Text type="supporting" color="secondary">Each idea is saved here so you can come back and change it. A timer shows when your design will be ready. Then you can watch it print in 3D, pick colours and send it to our printer.</Text>
          {instant && <Banner status="info" title="Don't want to wait?"
            description={instant.exact ? undefined : "For the special shape you described, our designer is the better choice."}
            endContent={<Button href={toolHref(instant.tool, instant.params)} label={`Make this ${instant.tool.name.toLowerCase()} now`} size="sm" variant="primary" />} />}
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
                {latest && <Status g={latest} requestId={r.id} />}
              </HStack>
              {latest && busyStatus(latest.status) && <Countdown since={latest.created_at} etaMinutes={etaMinutes} working={r.designer_status === "in_progress"} />}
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
                      <Item key={g.id} label={`v${g.revision}: ${g.prompt}`} description={new Date(g.created_at).toLocaleString("en-AU")} endContent={<Status g={g} requestId={r.id} />} />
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
