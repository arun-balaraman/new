"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { browserClient } from "@/lib/supabase-browser";
import { postJson } from "@/lib/fetchjson";
import { loadDesign, type LoadedDesign } from "@/lib/design-file";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Banner } from "@astryxdesign/core/Banner";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Center } from "@astryxdesign/core/Center";
import { Divider } from "@astryxdesign/core/Divider";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import DownloadButton from "@/components/DownloadButton";
import { estimateFromMesh, quotePrint, MAX_COLOURS, MAX_PRINT_FILE_MB, MAX_QUANTITY, PETG_COLOURS, PETG_HEX, PRINT_PRICING } from "@/lib/print-pricing";

const PrintPreview = dynamic(() => import("@/components/PrintPreview"), {
  ssr: false, loading: () => <Stage><Spinner size="lg" /></Stage>,
});

const BED_MM = 256;
/** Empty build plate shown while the 3D preview loads. */
const Stage = ({ children }: { children: React.ReactNode }) => (
  <section className="stage" style={{ aspectRatio: "4/3" }}><Center height="100%">{children}</Center></section>
);
const Swatch = ({ c }: { c: string }) => (
  <span aria-hidden style={{ width: 12, height: 12, borderRadius: 99, background: PETG_HEX[c], border: "1px solid var(--color-border)", display: "inline-block" }} />
);
const DEFAULTS = ["Green", "White", "Red", "Yellow"]; // what's loaded in the AMS most days
const aud = (n: number) => `$${n.toFixed(2)}`;
const hours = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export default function DesignStudio({ generationId, title, revision }: { generationId: string; title: string; revision: number }) {
  const [design, setDesign] = useState<LoadedDesign | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [partColours, setPartColours] = useState<string[]>(["Green"]);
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
        if (loaded.parts.length) setPartColours(loaded.parts.map((_, i) => DEFAULTS[i % DEFAULTS.length]));
        if (!loaded.parts.length && !loaded.printable) setLoadErr("We couldn't find a printable model in this design. Download it to have a look, or ask our designer for a change.");
      } catch (e) { if (live) setLoadErr((e as Error).message); }
    })();
    return () => { live = false; };
  }, [generationId]);

  const parts = design?.parts ?? [];
  const distinct = useMemo(() => [...new Set(partColours)], [partColours]);
  const hex = useMemo(() => partColours.map((c) => PETG_HEX[c]), [partColours]);
  const clear = useMemo(() => partColours.map((c) => c === "Transparent"), [partColours]);
  const est = design?.stats ? estimateFromMesh(design.stats.volume, design.stats.area) : null;
  const quote = est ? quotePrint(est.grams, est.seconds, quantity, distinct.length) : null;
  const tooBig = design?.stats ? design.stats.size.some((s) => s > BED_MM) : false;
  const tooMany = distinct.length > MAX_COLOURS;
  const fileMb = design?.printable ? design.printable.bytes.byteLength / 1024 / 1024 : 0;
  const pickers = parts.length ? parts.map((p) => p.name) : ["Colour"];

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
    <Grid columns={{ minWidth: 340, repeat: "fit" }} gap={6} align="start">
      <VStack gap={3}>
        {loadErr && <Banner status="warning" title={loadErr} />}
        {!design && !loadErr && <Stage><Spinner size="lg" label="Loading your design…" /></Stage>}
        {parts.length > 0 && <PrintPreview parts={parts} colours={hex} transparent={clear} printSeconds={est?.seconds} />}
        {design && !parts.length && design.printable && (
          <Banner status="success" title="This file can't be shown in 3D here, but it's ready to print." description="Download it to look at it in your own slicer, or send it straight to print." />
        )}
        <HStack gap={3} hAlign="between" vAlign="center" wrap="wrap">
          <Text type="supporting" color="secondary">
            {design?.stats ? <>{design.stats.size.map((s) => s.toFixed(0)).join(" × ")} mm · {(design.stats.volume / 1000).toFixed(1)} cm³{design.laidOut ? ` · ${parts.length} parts laid out the way we'll print them` : ""}</> : "Drag to turn the model."}
          </Text>
          <DownloadButton href={`/api/generations/${generationId}/download`} label="Download the files" variant="secondary" />
        </HStack>
      </VStack>

      <Card padding={6} elevation="low">
        <VStack gap={4}>
          <VStack gap={1}>
            <Heading level={2}>Choose your print</Heading>
            <Text type="supporting" color="secondary">PETG on our Bambu Lab printer. Pick colours and watch them change on the model.</Text>
          </VStack>

          {pickers.map((name, i) => (
            <HStack key={i} gap={2} vAlign="end">
              <Swatch c={partColours[i] ?? "Green"} />
              <Selector label={name} options={[...PETG_COLOURS]} value={partColours[i] ?? "Green"} width="100%"
                onChange={(v) => { if (v) setPartColours((cur) => pickers.map((_, k) => (k === i ? v : cur[k] ?? "Green"))); }} />
            </HStack>
          ))}
          {parts.length > 1 && <Text type="supporting" color="secondary">Up to {MAX_COLOURS} colours. Each extra colour adds {aud(PRINT_PRICING.extraColourFee)} for filament swaps.</Text>}
          {tooMany && <Banner status="error" title={`Pick ${MAX_COLOURS} colours or fewer. Our printer holds ${MAX_COLOURS} spools at once.`} />}

          <NumberInput label="How many" min={1} max={MAX_QUANTITY} value={quantity}
            onChange={(n) => setQuantity(Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(n) || 1)))} />
          <TextArea label="Notes" isOptional rows={2} maxLength={600} value={notes} onChange={(v) => setNotes(v)}
            placeholder="e.g. make it 20% bigger, needs to be strong, it's a gift" />
          {tooBig && <Banner status="warning" title={`This is bigger than our ${BED_MM} mm build plate. We'll split it or scale it down and check with you first.`} />}

          <Divider />
          {quote ? (
            <VStack gap={2}>
              <HStack gap={2} vAlign="end"><Text type="display-3">about {aud(quote.total)}</Text><Text color="secondary">estimate</Text></HStack>
              <List density="compact" edge="flush">
                <Item layout="inline" label="Filament" endContent={<Text type="supporting">{quantity} × ~{Math.round(quote.grams_each)} g PETG</Text>} />
                <Item layout="inline" label="Print time" endContent={<Text type="supporting">~{hours(est!.seconds)} each</Text>} />
                <Item layout="inline" label="Colours" endContent={<Text type="supporting">{distinct.join(", ")}</Text>} />
                <Item layout="inline" label="Postage" endContent={<Text type="supporting">{aud(PRINT_PRICING.postage)}</Text>} />
              </List>
              <Text type="supporting" color="secondary">Your exact quote comes from slicing, and you only pay after you see it.</Text>
            </VStack>
          ) : design && <Text type="supporting" color="secondary">We&apos;ll price this once it&apos;s sliced, usually within the hour. You only pay after you see the quote.</Text>}

          {err && <Banner status="error" title={err} />}
          {fileMb > MAX_PRINT_FILE_MB && <Banner status="warning" title="This design is too big to send from here. Reply to our designer's note and we'll set it up for you." />}
          {sent ? (
            <Banner status="success" title="Sent to print! We're slicing it now for your exact quote."
              endContent={<Button href="/print" label="Track it on Your prints" size="sm" variant="primary" />} />
          ) : (
            <Button label={busy ? "Sending…" : "Send to print"} variant="primary" size="lg" width="100%" isLoading={busy} onClick={sendToPrint}
              isDisabled={!design?.printable || tooMany || fileMb > MAX_PRINT_FILE_MB} />
          )}
          <Text type="supporting" color="secondary">Printing starts at {aud(PRINT_PRICING.minimumOrder)}, plus {aud(PRINT_PRICING.postage)} flat postage anywhere in Australia.</Text>
        </VStack>
      </Card>
    </Grid>
  );
}
