"use client";
import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase-browser";
import { postJson } from "@/lib/fetchjson";
import { stlStats, type MeshStats } from "@/lib/stl";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { FileInput } from "@astryxdesign/core/FileInput";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Banner } from "@astryxdesign/core/Banner";
import { Badge } from "@astryxdesign/core/Badge";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { estimateFromMesh, quotePrint, MAX_COLOURS, MAX_PRINT_FILE_MB, MAX_QUANTITY, PETG_COLOURS, PRINT_PRICING } from "@/lib/print-pricing";

export type PrintOrder = {
  id: string; file_name: string; colours: string[]; quantity: number; notes: string | null;
  est_grams: number | null; est_cents: number | null; status: string;
  sliced_grams: number | null; sliced_seconds: number | null; plates: number | null; shop_note: string | null;
  price_cents: number | null; quoted_at: string | null; paid_at: string | null; created_at: string; updated_at: string;
};

const SWATCH: Record<string, string> = {
  Black: "#111", White: "#f4f4f4", Grey: "#8a8f98", Red: "#d33", Blue: "#2f6fe0", Green: "#2a9d55",
  Yellow: "#f2c200", Orange: "#f07a1a", Brown: "#7a4b2a", Transparent: "linear-gradient(135deg,#ffffff22,#ffffff88)",
};
type Tone = "neutral" | "info" | "success" | "error";
const STATUS: Record<string, [string, Tone]> = {
  quoting: ["Slicing your model", "neutral"], review: ["We're checking your file", "info"], quoted: ["Quote ready", "success"],
  paid: ["Paid · in the print queue", "success"], printing: ["Printing", "success"], ready: ["Printed · ready", "success"],
  shipped: ["Sent", "success"], cancelled: ["Cancelled", "error"],
};
const Swatch = ({ c }: { c: string }) => (
  <span aria-hidden style={{ width: 14, height: 14, borderRadius: 99, background: SWATCH[c], border: "1px solid var(--color-border)", display: "inline-block" }} />
);
const BED_MM = 256; // Bambu Lab X1/P1/P2 series build plate
const aud = (c: number) => `$${(c / 100).toFixed(2)}`;
const hours = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export default function PrintOrders({ initial, hasIdeas = false }: { initial: PrintOrder[]; hasIdeas?: boolean }) {
  const [orders, setOrders] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [mesh, setMesh] = useState<MeshStats | null>(null);
  const [colours, setColours] = useState<string[]>(["Black"]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Refresh orders that are waiting on the slicer.
  useEffect(() => {
    const waiting = orders.filter((o) => o.status === "quoting" || o.status === "paid" || o.status === "printing");
    if (!waiting.length) return;
    const t = setTimeout(async () => {
      const fresh = await Promise.all(waiting.map(async (o) => {
        const r = await fetch(`/api/print/orders/${o.id}`); return r.ok ? (await r.json()) as PrintOrder : null;
      }));
      const byId = new Map(fresh.filter(Boolean).map((o) => [o!.id, o!]));
      setOrders((cur) => cur.map((o) => byId.get(o.id) ?? o));
    }, 20000);
    return () => clearTimeout(t);
  }, [orders]);

  async function pick(picked: File | File[] | null) {
    const f = Array.isArray(picked) ? picked[0] ?? null : picked;
    setErr(null); setMesh(null); setFile(f);
    if (!f) return;
    const ext = f.name.split(".").pop()?.toLowerCase();
    if (!["stl", "3mf", "obj"].includes(ext ?? "")) { setErr("Please choose an STL, 3MF or OBJ file."); setFile(null); return; }
    if (f.size > MAX_PRINT_FILE_MB * 1024 * 1024) { setErr(`Files can be up to ${MAX_PRINT_FILE_MB} MB.`); setFile(null); return; }
    if (ext === "stl") setMesh(stlStats(await f.arrayBuffer()));
  }

  const est = mesh ? estimateFromMesh(mesh.volume, mesh.area) : null;
  const estQuote = est ? quotePrint(est.grams, est.seconds, quantity, colours.length) : null;
  const tooBig = mesh ? mesh.size.some((s) => s > BED_MM) : false;

  function toggle(c: string) {
    setColours((cur) => cur.includes(c) ? (cur.length > 1 ? cur.filter((x) => x !== c) : cur) : cur.length < MAX_COLOURS ? [...cur, c] : cur);
  }

  async function submit() {
    if (!file) return;
    setBusy("new"); setErr(null);
    try {
      const u = await postJson("/api/print/upload-url", { filename: file.name, bytes: file.size });
      if (!u.ok) throw new Error(u.data.error ?? "Upload refused");
      const { error } = await browserClient().storage.from(u.data.bucket).uploadToSignedUrl(u.data.path, u.data.token, file);
      if (error) throw new Error("Upload failed. Please try again.");
      const r = await postJson("/api/print/orders", {
        path: u.data.path, fileName: file.name, bytes: file.size, colours, quantity, notes,
        volume: mesh?.volume, area: mesh?.area,
      });
      if (!r.ok) throw new Error(r.data.error ?? "Could not place the order");
      const now = new Date().toISOString();
      setOrders((cur) => [{
        id: r.data.id, file_name: file.name, colours, quantity, notes: notes || null,
        est_grams: est ? Math.round(est.grams * 100) / 100 : null, est_cents: estQuote?.total_cents ?? null, status: "quoting",
        sliced_grams: null, sliced_seconds: null, plates: null, shop_note: null, price_cents: null,
        quoted_at: null, paid_at: null, created_at: now, updated_at: now,
      }, ...cur]);
      setFile(null); setMesh(null); setNotes(""); setQuantity(1);
    } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  }

  async function pay(id: string) {
    setBusy(id); setErr(null);
    const r = await postJson(`/api/print/orders/${id}/checkout`);
    if (r.ok && r.data.url) { window.location.href = r.data.url; return; }
    setErr(r.data.error ?? "Could not start checkout"); setBusy(null);
  }

  async function cancel(id: string) {
    setBusy(id); setErr(null);
    const res = await fetch(`/api/print/orders/${id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    if (res.ok) setOrders((cur) => cur.map((o) => o.id === id ? { ...o, status: "cancelled" } : o));
    else setErr(d.error ?? "Could not cancel");
    setBusy(null);
  }

  return (
    <VStack gap={6}>
      {orders.length === 0 && (
        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <Text>No prints yet. Open a finished design on Your ideas, pick colours and press Send to print.</Text>
            <Button href="/ideas" label="Go to your ideas" variant="primary" size="sm" />
          </VStack>
        </Card>
      )}
      {orders.length > 0 && <Heading level={2}>Your print orders</Heading>}
      {orders.map((o) => {
        const [label, tone] = STATUS[o.status] ?? [o.status, "neutral" as Tone];
        return (
          <Card padding={5} key={o.id}>
            <VStack gap={3}>
              <HStack gap={3} hAlign="between" vAlign="start" wrap="wrap">
                <VStack gap={1} style={{ minWidth: 0, flex: 1 }}>
                  <Heading level={3} wordBreak="break-word">{o.file_name}</Heading>
                  <Text type="supporting" color="secondary">{o.quantity} × PETG in {o.colours.join(", ")} · ordered {new Date(o.created_at).toLocaleString("en-AU")}</Text>
                </VStack>
                <Badge variant={tone} label={label} icon={o.status === "quoting" ? <Spinner size="sm" shade="inherit" /> : undefined} />
              </HStack>
              {o.notes && <Text type="supporting" wordBreak="break-word">Your notes: {o.notes}</Text>}
              {o.status === "quoting" && o.est_cents && <Text type="supporting" color="secondary">Rough estimate {aud(o.est_cents)}. Your exact quote appears here once it&apos;s sliced.</Text>}
              {o.price_cents && o.sliced_grams && o.sliced_seconds && (
                <HStack gap={3} hAlign="between" vAlign="center" wrap="wrap">
                  <Text type="supporting" color="secondary">{Math.round(o.sliced_grams)} g of PETG and {hours(o.sliced_seconds)} of printing per copy{o.plates && o.plates > 1 ? ` (${o.plates} plates)` : ""} · includes ${PRINT_PRICING.postage.toFixed(2)} postage</Text>
                  <Text type="display-3">{aud(o.price_cents)}</Text>
                </HStack>
              )}
              {o.shop_note && <Banner status="info" title={`Note from us: ${o.shop_note}`} />}
              {(o.status === "quoted" || ["quoting", "review", "quoted"].includes(o.status)) && (
                <HStack gap={2} wrap="wrap">
                  {o.status === "quoted" && <Button size="sm" variant="primary" isLoading={busy === o.id} isDisabled={busy !== null && busy !== o.id}
                    label={`Accept and pay ${aud(o.price_cents ?? 0)}`} onClick={() => pay(o.id)} />}
                  {["quoting", "review", "quoted"].includes(o.status) && <Button size="sm" variant="ghost" label="Cancel" isDisabled={busy !== null} onClick={() => cancel(o.id)} />}
                </HStack>
              )}
            </VStack>
          </Card>
        );
      })}
      <Collapsible defaultIsOpen={orders.length === 0 && !hasIdeas} trigger={<Text weight="semibold">Have your own 3D file? Upload it for a quote</Text>}>
      <Card padding={6} elevation="low">
        <VStack gap={5}>
          <Text color="secondary">Made it yourself or found it online? Send us the file and we&apos;ll quote it the same way.</Text>
          <VStack gap={2}>
            <FileInput mode="dropzone" label="Your 3D model" description={`STL, 3MF or OBJ, up to ${MAX_PRINT_FILE_MB} MB`}
              accept=".stl,.3mf,.obj" value={file} onChange={pick} />
            {mesh && <Text type="supporting" color="secondary">Size {mesh.size.map((s) => s.toFixed(0)).join(" × ")} mm · {(mesh.volume / 1000).toFixed(1)} cm³</Text>}
          </VStack>
          {tooBig && <Banner status="warning" title={`This model is bigger than our ${BED_MM} mm build plate. We can split it or scale it down; tell us in the notes.`} />}

          <VStack gap={2}>
            <HStack gap={2} vAlign="center"><Text weight="semibold">Colours</Text><Text type="supporting" color="secondary">PETG, pick up to {MAX_COLOURS}</Text></HStack>
            <HStack gap={2} wrap="wrap">
              {PETG_COLOURS.map((c) => (
                <ToggleButton key={c} size="sm" label={c} icon={<Swatch c={c} />} isPressed={colours.includes(c)} onPressedChange={() => toggle(c)} />
              ))}
            </HStack>
            {colours.length > 1 && <Text type="supporting" color="secondary">Each extra colour adds ${PRINT_PRICING.extraColourFee.toFixed(2)} for filament swaps. Say which part goes in which colour below, or upload a coloured 3MF.</Text>}
          </VStack>

          <Grid columns={{ minWidth: 160, repeat: "fit" }} gap={4}>
            <NumberInput label="How many" min={1} max={MAX_QUANTITY} value={quantity}
              onChange={(n) => setQuantity(Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(n) || 1)))} />
            <TextArea label="Notes" isOptional rows={2} maxLength={1000} value={notes} onChange={(v) => setNotes(v)}
              placeholder="e.g. lid in white, base in black; needs to be strong; scale to 120 mm tall" />
          </Grid>

          {estQuote && (
            <Banner status="success" title={`Rough estimate: about ${aud(estQuote.total_cents)}`}
              description={`Includes $${PRINT_PRICING.postage.toFixed(2)} postage for ${quantity} (${Math.round(estQuote.grams_each)} g each, ~${hours(est!.seconds)} each). Your real quote comes from slicing, usually within the hour while our printer PC is on.`} />
          )}
          {file && !mesh && <Text type="supporting" color="secondary">We&apos;ll price this file once it&apos;s sliced.</Text>}
          {err && <Banner status="error" title={err} />}
          <Button label={busy === "new" ? "Uploading…" : "Upload and get my quote"} variant="primary" size="lg" width="100%"
            isLoading={busy === "new"} isDisabled={!file || (busy !== null && busy !== "new")} onClick={submit} />
          <Text type="supporting" color="secondary">Prices in AUD. Printing starts at ${PRINT_PRICING.minimumOrder.toFixed(2)}, plus ${PRINT_PRICING.postage.toFixed(2)} flat postage anywhere in Australia. You only pay after you see the quote.</Text>
        </VStack>
      </Card>
      </Collapsible>
    </VStack>
  );
}
