"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { browserClient } from "@/lib/supabase-browser";
import { postJson } from "@/lib/fetchjson";
import { loadDesign, type LoadedDesign } from "@/lib/design-file";
import { estimateFromMesh, quotePrint, MAX_COLOURS, MAX_PRINT_FILE_MB, MAX_QUANTITY, PETG_COLOURS, PETG_HEX, PRINT_PRICING } from "@/lib/print-pricing";
import { Grid } from "@astryxdesign/core/Grid";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Selector } from "@astryxdesign/core/Selector";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Divider } from "@astryxdesign/core/Divider";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import DownloadButton from "@/components/DownloadButton";

const PrintPreview = dynamic(() => import("@/components/PrintPreview"), { ssr: false, loading: () => <Skeleton height={420} /> });

const BED_MM = 256;
const DEFAULTS = ["Green", "White", "Red", "Yellow"]; // what's loaded in the AMS most days
const aud = (n: number) => `$${n.toFixed(2)}`;
const hours = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const COLOUR_OPTIONS = PETG_COLOURS.map((c) => ({
  value: c, label: c,
  icon: <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><circle cx="7" cy="7" r="6.5" fill={PETG_HEX[c]} stroke="currentColor" strokeOpacity="0.25" /></svg>,
}));

export default function DesignStudio({ generationId, title, revision }: { generationId: string; title: string; revision: number }) {
  const [design, setDesign] = useState<LoadedDesign | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [partColours, setPartColours] = useState<string[]>([]);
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
        setPartColours(loaded.parts.map((_, i) => DEFAULTS[i % DEFAULTS.length]));
        if (!loaded.parts.length && !loaded.printable) setLoadErr("We couldn't find a printable model in this design. Download it to have a look, or ask our designer for a change.");
      } catch (e) { if (live) setLoadErr((e as Error).message); }
    })();
    return () => { live = false; };
  }, [generationId]);

  const parts = design?.parts ?? [];
  const distinct = useMemo(() => [...new Set(partColours.length ? partColours : ["Green"])], [partColours]);
  const hex = useMemo(() => partColours.map((c) => PETG_HEX[c]), [partColours]);
  const clear = useMemo(() => partColours.map((c) => c === "Transparent"), [partColours]);
  const est = design?.stats ? estimateFromMesh(design.stats.volume, design.stats.area) : null;
  const quote = est ? quotePrint(est.grams, est.seconds, quantity, distinct.length) : null;
  const tooBig = design?.stats ? design.stats.size.some((s) => s > BED_MM) : false;
  const tooMany = distinct.length > MAX_COLOURS;
  const fileMb = design?.printable ? design.printable.bytes.byteLength / 1024 / 1024 : 0;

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
    <Grid columns={{ minWidth: 320, repeat: "fit" }} gap={6}>
      <VStack gap={3}>
        {loadErr && <Banner status="warning" title={loadErr} />}
        {!design && !loadErr && <Skeleton height={420} />}
        {parts.length > 0 && <PrintPreview parts={parts} colours={hex} transparent={clear} printSeconds={est?.seconds} />}
        {design && !parts.length && design.printable && (
          <Banner status="info" title="This file can't be shown in 3D here, but it's ready to print." description="Download it to look at it in your own slicer, or send it straight to print." />
        )}
        {design?.stats && (
          <Text type="supporting" color="secondary">
            {design.stats.size.map((s) => s.toFixed(0)).join(" × ")} mm · {(design.stats.volume / 1000).toFixed(1)} cm³
            {design.laidOut ? ` · ${parts.length} parts laid out on the plate the way we'll print them` : ""}
          </Text>
        )}
        <HStack gap={2}><DownloadButton href={`/api/generations/${generationId}/download`} label="Download the files" /></HStack>
      </VStack>

      <Card padding={6} elevation="low">
        <VStack gap={5}>
          <VStack gap={1}>
            <Heading level={2}>Choose your print</Heading>
            <Text color="secondary">PETG on our Bambu Lab printer. Pick colours and see them on the model as you go.</Text>
          </VStack>

          {parts.length > 0 ? (
            <VStack gap={3}>
              {parts.map((p, i) => (
                <Selector key={i} label={parts.length > 1 ? p.name : "Colour"} options={COLOUR_OPTIONS} value={partColours[i] ?? "Green"}
                  onChange={(v) => v && setPartColours((cur) => cur.map((c, k) => (k === i ? v : c)))}
                />
              ))}
              {parts.length > 1 && <Text type="supporting" color="secondary">Up to {MAX_COLOURS} colours. Each extra colour adds ${PRINT_PRICING.extraColourFee.toFixed(2)} for filament swaps.</Text>}
              {tooMany && <Banner status="error" title={`Pick ${MAX_COLOURS} colours or fewer. Our printer holds ${MAX_COLOURS} spools at once.`} />}
            </VStack>
          ) : (
            <Selector label="Colour" options={COLOUR_OPTIONS} value={partColours[0] ?? "Green"} onChange={(v) => v && setPartColours([v])} />
          )}

          <Grid columns={{ minWidth: 140, repeat: "fit" }} gap={4}>
            <NumberInput label="How many" min={1} max={MAX_QUANTITY} value={quantity}
              onChange={(n) => setQuantity(Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(n) || 1)))} />
          </Grid>
          <TextArea label="Notes" isOptional rows={2} maxLength={600} value={notes} onChange={(v) => setNotes(v)}
            placeholder="e.g. make it 20% bigger, needs to be strong, it's a gift" />

          {tooBig && <Banner status="warning" title={`This is bigger than our ${BED_MM} mm build plate. We'll split it or scale it down and check with you first.`} />}

          <Divider />
          {quote ? (
            <VStack gap={1}>
              <HStack gap={2} hAlign="between" vAlign="end" wrap="wrap">
                <Text color="secondary">Estimated price</Text>
                <Text type="display-3">about {aud(quote.total)}</Text>
              </HStack>
              <Text type="supporting" color="secondary">
                {quantity} × ~{Math.round(quote.grams_each)} g, ~{hours(est!.seconds)} printing each, {distinct.length} colour{distinct.length === 1 ? "" : "s"}, includes {aud(PRINT_PRICING.postage)} postage. Your exact quote comes from slicing, and you only pay after you see it.
              </Text>
            </VStack>
          ) : design && (
            <Text type="supporting" color="secondary">We&apos;ll price this once it&apos;s sliced, usually within the hour. You only pay after you see the quote.</Text>
          )}

          {err && <Banner status="error" title={err} />}
          {fileMb > MAX_PRINT_FILE_MB && <Banner status="warning" title="This design is too big to send from here. Reply to our designer's note and we'll set it up for you." />}
          {sent ? (
            <Banner status="success" title="Sent to print" description="We're slicing it now for your exact quote. You'll accept and pay on Your prints."
              endContent={<Button href="/print" label="Track your print" size="sm" variant="primary" />} />
          ) : (
            <Button label={busy ? "Sending…" : "Send to print"} variant="primary" size="lg" width="100%" isLoading={busy}
              isDisabled={!design?.printable || busy || tooMany || fileMb > MAX_PRINT_FILE_MB} onClick={sendToPrint} />
          )}
          <Badge label={`From ${aud(PRINT_PRICING.minimumOrder)} + ${aud(PRINT_PRICING.postage)} postage`} />
        </VStack>
      </Card>
    </Grid>
  );
}

