"use client";
import { useEffect, useState } from "react";
import { postJson } from "@/lib/fetchjson";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Banner } from "@astryxdesign/core/Banner";
import { Badge } from "@astryxdesign/core/Badge";
import { Spinner } from "@astryxdesign/core/Spinner";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import DownloadButton from "@/components/DownloadButton";

type Gen = { id: string; kind: string; prompt: string | null; status: string; created_at: string };

export default function Creator({ initial, outOfFree }: { initial: Gen[]; outOfFree: boolean }) {
  const [gens, setGens] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ msg: string; upgrade?: boolean } | null>(outOfFree ? { msg: "You've used today's free changes. They reset at midnight.", upgrade: true } : null);

  // Poll any in-progress generations.
  useEffect(() => {
    const pending = gens.filter((g) => g.status === "processing" || g.status === "pending");
    if (!pending.length) return;
    const t = setTimeout(async () => {
      const updates = await Promise.all(pending.map(async (g) => {
        const r = await fetch(`/api/generations/${g.id}`); const d = await r.json().catch(() => ({}));
        return { id: g.id, status: d.status ?? g.status };
      }));
      setGens((cur) => cur.map((g) => ({ ...g, status: updates.find((u) => u.id === g.id)?.status ?? g.status })));
    }, 6000);
    return () => clearTimeout(t);
  }, [gens]);

  function pick(picked: File | File[] | null) {
    const f = Array.isArray(picked) ? picked[0] ?? null : picked;
    setFile(f); setImage(null);
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) { setFile(null); return setErr({ msg: "Use a PNG, JPEG or WebP image" }); }
    if (f.size > 3 * 1024 * 1024) { setFile(null); return setErr({ msg: "Image must be under 3 MB" }); }
    const reader = new FileReader(); reader.onload = () => setImage(String(reader.result)); reader.readAsDataURL(f); setErr(null);
  }

  async function submit() {
    setBusy(true); setErr(null);
    const r = await postJson("/api/generate", { kind: "image", image });
    setBusy(false);
    if (!r.ok) return setErr({ msg: r.data.error ?? "Something went wrong", upgrade: r.data.upgrade });
    setGens((g) => [{ id: r.data.id, kind: "image", prompt: "(image)", status: "processing", created_at: new Date().toISOString() }, ...g]);
    setImage(null); setFile(null);
  }

  return (
    <Grid columns={{ minWidth: 320, repeat: "fit" }} gap={5} align="start">
      <Card padding={6}>
        <VStack gap={4}>
          <FileInput mode="dropzone" label="Your photo" description="PNG, JPEG or WebP, up to 3 MB. One object, plain background works best."
            accept="image/png,image/jpeg,image/webp" value={file} onChange={pick} />
          {image && <img src={image} alt="Your upload" style={{ maxHeight: 200, objectFit: "contain", borderRadius: "var(--radius-container)" }} />}
          {err && <Banner status="warning" title={err.msg} endContent={err.upgrade ? <Button href="/pricing" label="Go unlimited" size="sm" variant="primary" /> : undefined} />}
          <Button label="Generate 3D model" variant="primary" width="100%" isLoading={busy} isDisabled={!image} onClick={submit} />
        </VStack>
      </Card>
      <Card padding={6}>
        <VStack gap={3}>
          <Heading level={3}>Your photo models</Heading>
          {!gens.length && <Text color="secondary">Nothing yet. You get 3 free changes every day.</Text>}
          <List hasDividers edge="flush">
            {gens.map((g) => (
              <Item key={g.id} label="From photo" description={new Date(g.created_at).toLocaleString("en-AU")}
                endContent={g.status === "succeeded" ? <DownloadButton href={`/api/generations/${g.id}/download`} />
                  : g.status === "failed" ? <Badge variant="error" label="Failed · not counted" />
                  : <Badge icon={<Spinner size="sm" shade="inherit" />} label="Building" />} />
            ))}
          </List>
        </VStack>
      </Card>
    </Grid>
  );
}
