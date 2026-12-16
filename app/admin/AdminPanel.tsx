"use client";
import { useState } from "react";
import { browserClient } from "@/lib/supabase-browser";
import { postJson } from "@/lib/fetchjson";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Banner } from "@astryxdesign/core/Banner";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import { Badge } from "@astryxdesign/core/Badge";

type P = { id: string; title: string; price_cents: number; published: boolean };
const one = (f: File | File[] | null) => (Array.isArray(f) ? f[0] ?? null : f);

async function upload(kind: "file" | "preview", f: File) {
  const r = await postJson("/api/admin/upload-url", { kind, filename: f.name });
  if (!r.ok) throw new Error(r.data.error ?? "Upload refused");
  const { error } = await browserClient().storage.from(r.data.bucket).uploadToSignedUrl(r.data.path, r.data.token, f);
  if (error) throw new Error(error.message);
  return r.data.path as string;
}

export default function AdminPanel({ products }: { products: P[] }) {
  const [items, setItems] = useState(products);
  const [title, setTitle] = useState(""); const [desc, setDesc] = useState(""); const [price, setPrice] = useState("2.00");
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ t: "success" | "error"; m: string } | null>(null); const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!file || !title.trim()) return; setBusy(true); setMsg(null);
    try {
      const filePath = await upload("file", file);
      const previewPath = preview ? await upload("preview", preview) : null;
      const r = await postJson("/api/admin/products", { title, description: desc, priceAud: Number(price), filePath, previewPath });
      if (!r.ok) throw new Error(r.data.error);
      setItems([{ id: r.data.id, title, price_cents: Math.round(Number(price) * 100), published: true }, ...items]);
      setTitle(""); setDesc(""); setFile(null); setPreview(null);
      setMsg({ t: "success", m: "Published to the store." });
    } catch (x) { setMsg({ t: "error", m: (x as Error).message }); }
    setBusy(false);
  }

  async function toggle(p: P) {
    const res = await fetch("/api/admin/products", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id, published: !p.published }) });
    if (res.ok) setItems(items.map((i) => (i.id === p.id ? { ...i, published: !i.published } : i)));
  }

  return (
    <Grid columns={{ minWidth: 320, repeat: "fit" }} gap={5} align="start">
      <Card padding={6}>
        <form onSubmit={save}>
          <VStack gap={4}>
            <Heading level={3}>Add a print file</Heading>
            <TextInput label="Title" isRequired value={title} onChange={(v) => setTitle(v.slice(0, 120))} />
            <TextArea label="Description" rows={3} maxLength={2000} value={desc} onChange={(v) => setDesc(v)} placeholder="Size, print settings, supports needed…" />
            <TextInput label="Price (AUD)" value={price} onChange={(v) => setPrice(v.replace(/[^\d.]/g, ""))} />
            <FileInput label="Print file" description=".stl, .3mf, .obj, .step or .zip" isRequired accept=".stl,.3mf,.obj,.step,.zip" value={file} onChange={(f) => setFile(one(f))} />
            <FileInput label="Preview image" isOptional accept="image/png,image/jpeg,image/webp" value={preview} onChange={(f) => setPreview(one(f))} />
            <Button type="submit" label="Upload and publish" variant="primary" width="100%" isLoading={busy} isDisabled={!file || !title.trim()} />
            {msg && <Banner status={msg.t} title={msg.m} />}
          </VStack>
        </form>
      </Card>
      <Card padding={6}>
        <VStack gap={3}>
          <Heading level={3}>Store files</Heading>
          {!items.length && <Text color="secondary">No files yet.</Text>}
          <List hasDividers edge="flush">
            {items.map((p) => (
              <Item key={p.id} label={p.title} description={`$${(p.price_cents / 100).toFixed(2)} AUD`}
                endContent={<>{!p.published && <Badge label="Hidden" />}<Button size="sm" variant="ghost" label={p.published ? "Unpublish" : "Publish"} onClick={() => toggle(p)} /></>} />
            ))}
          </List>
        </VStack>
      </Card>
    </Grid>
  );
}
