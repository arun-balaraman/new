"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/fetchjson";
import { DesignError, Engine } from "@/lib/instant/engine";
import { toolHref } from "@/lib/instant/match";
import { buildDesign, sizeOf, toolById, type MeshPart, type Params } from "@/lib/instant/tools";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Selector } from "@astryxdesign/core/Selector";
import { Slider } from "@astryxdesign/core/Slider";
import { Switch } from "@astryxdesign/core/Switch";
import { Banner } from "@astryxdesign/core/Banner";
import { Divider } from "@astryxdesign/core/Divider";
import { estimateFromMesh, PETG_HEX, quotePrint } from "@/lib/print-pricing";

const InstantPreview = dynamic(() => import("@/components/InstantPreview"), { ssr: false });
const COLOURS = [PETG_HEX.Green, PETG_HEX.White, PETG_HEX.Red]; // same order as the colour picker that follows

let engine: Promise<Engine> | null = null;
const getEngine = () => (engine ??= Engine.create(async (name) => {
  const r = await fetch(`/instant/${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}).catch((e) => { engine = null; throw e; }));

export default function Maker({ toolId, initial, signedIn }: { toolId: string; initial: Params; signedIn: boolean }) {
  const tool = toolById(toolId)!;
  const router = useRouter();
  const [params, setParams] = useState(initial);
  const [parts, setParts] = useState<MeshPart[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [err, setErr] = useState<{ msg: string; upgrade?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const turn = useRef(0);
  const work = useRef<Promise<unknown>>(Promise.resolve());

  // Rebuild shortly after each change. Builds run one at a time, and only the newest one is shown.
  useEffect(() => {
    const mine = ++turn.current;
    const t = setTimeout(() => {
      work.current = work.current.then(async () => {
        if (mine !== turn.current) return;
        try {
          const built = await buildDesign(await getEngine(), tool, params);
          if (mine === turn.current) { setParts(built); setProblem(null); }
        } catch (e) {
          if (mine !== turn.current) return;
          if (!(e instanceof DesignError)) console.error(e);
          setProblem(e instanceof DesignError ? e.message : "The 3D view couldn't load. Check your connection and reload the page.");
        }
      });
    }, 60);
    // Settings live in the address, so they survive signing in and can be shared.
    const u = setTimeout(() => history.replaceState(history.state, "", toolHref(tool, params)), 400);
    return () => { clearTimeout(t); clearTimeout(u); };
  }, [params, tool]);

  const size = useMemo(() => (parts.length ? sizeOf(parts) : null), [parts]);
  const quote = useMemo(() => {
    if (!parts.length) return null;
    const est = estimateFromMesh(parts.reduce((n, p) => n + p.volume, 0), parts.reduce((n, p) => n + p.area, 0));
    return quotePrint(est.grams, est.seconds, 1, 1);
  }, [parts]);
  const set = (key: string, value: string | number | boolean) => { setErr(null); setParams((p) => ({ ...p, [key]: value })); };

  async function save() {
    setSaving(true); setErr(null);
    try {
      const r = await postJson("/api/instant", { tool: tool.id, params });
      if (r.ok) { router.push(`/ideas/${r.data.requestId}`); return; } // stay busy until the next page shows
      setErr({ msg: r.data.error ?? "Could not save your design. Please try again.", upgrade: r.data.upgrade });
    } catch { setErr({ msg: "Could not reach the site. Check your connection and try again." }); }
    setSaving(false);
  }

  return (
    <Grid columns={{ minWidth: 340, repeat: "fit" }} gap={6} align="start">
      <VStack gap={2}>
        <section className="stage" style={{ opacity: problem && parts.length ? 0.45 : 1 }}>
          <InstantPreview parts={parts} colours={COLOURS} stand={tool.stand} label={`3D view of your ${tool.name.toLowerCase()}. Drag to turn it.`} />
          {!parts.length && !problem && <span className="stage-tag"><i />Loading 3D</span>}
        </section>
        <Text type="supporting" color="secondary">{size ? <>{size.map((s) => s.toFixed(0)).join(" × ")} mm on the plate{tool.stand ? ", printed on its side" : ""} · </> : null}Drag to turn it. You pick the colours after you save.</Text>
      </VStack>
      <Card padding={6} elevation="low">
        <VStack gap={4}>
          {tool.fields.map((f) => {
            const v = params[f.key];
            if (f.type === "toggle") return <Switch key={f.key} label={f.label} description={f.hint} value={v as boolean} onChange={(c) => set(f.key, c)} />;
            if (f.type === "text") return <TextInput key={f.key} label={f.label} description={f.hint} value={v as string} autoComplete="off" onChange={(t) => set(f.key, t.slice(0, f.maxLength))} />;
            if (f.type === "select") return (
              <Selector key={f.key} label={f.label} options={f.options} value={v as string} width="100%" onChange={(o) => { if (o) set(f.key, o); }} />
            );
            const unit = f.unit === "°" ? "°" : f.unit ? ` ${f.unit}` : "";
            return (
              <VStack key={f.key} gap={1}>
                <Slider label={f.label} min={f.min} max={f.max} step={f.step} value={v as number} valueDisplay="text"
                  formatValue={(n) => `${n}${unit}`} onChange={(n: number) => set(f.key, n)} />
                {f.hint && <Text type="supporting" color="secondary">{f.hint}</Text>}
              </VStack>
            );
          })}
          <VStack gap={2} aria-live="polite">
            {problem && <Banner status="warning" title={problem} />}
            {err && <Banner status="error" title={err.msg} endContent={err.upgrade ? <Button href="/pricing" label="Go unlimited" size="sm" variant="primary" /> : undefined} />}
          </VStack>
          <Divider />
          {signedIn ? (
            <Button label={saving ? "Saving…" : "Save and choose colours"} variant="primary" size="lg" width="100%" isLoading={saving} onClick={save}
              isDisabled={!!problem || !parts.length} />
          ) : (
            <Button href={`/login?next=${encodeURIComponent(toolHref(tool, params))}`} label="Sign in to save it" variant="primary" size="lg" width="100%" />
          )}
          <Text type="supporting" color="secondary">
            Saving gives you the print files (3MF and STL) and counts as one of your designs for the day.
            {quote && <> Want us to print it? About ${quote.total.toFixed(2)} posted, in one colour.</>}
          </Text>
        </VStack>
      </Card>
    </Grid>
  );
}
