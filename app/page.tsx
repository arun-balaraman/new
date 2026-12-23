import Link from "next/link";
import ToolGrid from "@/components/ToolGrid";
import { adminClient } from "@/lib/supabase-server";
import { FREE_CHANGES_PER_DAY } from "@/lib/env";
import { STORE_FREE } from "@/lib/store";

export const dynamic = "force-dynamic";

type DailyModel = { id: string; title: string; description: string | null; made_on: string; preview_path: string; product_id: string | null };

function dayLabel(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
}

const HOW = [
  ["Describe it", "Tell us what you want printed, in your own words. Rough size and style help."],
  ["Watch the timer", "A countdown shows when your design will be ready. We design every idea by hand."],
  ["See it print", "Your design prints layer by layer on screen. Turn it around and pick a colour for each part."],
  ["Send it to print", "One button sends it to our Bambu Lab printer. You get an exact quote before you pay."],
];

export default async function Home() {
  // The gallery must never take the home page down: if Supabase isn't configured yet or the
  // 002 database update hasn't been run, show the empty state instead of an error.
  let models: DailyModel[] = [];
  let img = (p: string) => p;
  try {
    const db = adminClient();
    const { data, error } = await db.from("daily_models")
      .select("id,title,description,made_on,preview_path,product_id")
      .eq("published", true).order("made_on", { ascending: false }).order("created_at", { ascending: false }).limit(120);
    if (error) console.error("daily_models", error.message);
    models = (data ?? []) as DailyModel[];
    img = (p: string) => db.storage.from("previews").getPublicUrl(p).data.publicUrl;
  } catch (e) {
    console.error("home gallery", (e as Error).message);
  }
  const days = new Map<string, DailyModel[]>();
  models.forEach((m) => days.set(m.made_on, [...(days.get(m.made_on) ?? []), m]));

  return (
    <div className="wrap">
      <section className="hero" style={{ padding: "60px 0 30px" }}>
        <h1>Fresh <em>3D models</em>, designed every day.</h1>
        <p>Everything our designers made recently. Like something? Grab the print file. Have your own idea? Describe it, watch your design print on screen, then send it to our printer.</p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <Link href="/make" className="btn">Make something now</Link>
          <Link href="/ideas" className="btn ghost">Ask our designer</Link>
          <Link href="/store" className="btn ghost">{STORE_FREE ? "Free print files" : "Browse print files"}</Link>
        </div>
        <p className="muted small" style={{ marginTop: 14 }}>{FREE_CHANGES_PER_DAY} free designs or changes every day · unlimited for $5 AUD/month</p>
      </section>

      <section className="section" style={{ paddingTop: 10 }}>
        <h2>Ready in seconds</h2>
        <p className="muted" style={{ marginTop: -14 }}>Type your details, see it in 3D straight away, then save it or send it to our printer.</p>
        <ToolGrid />
      </section>

      <section className="section" style={{ paddingTop: 10 }}>
        <h2>Want something one of a kind?</h2>
        <div className="grid steps">
          {HOW.map(([t, d], i) => (
            <div className="card" key={t}><div className="num">{String(i + 1).padStart(2, "0")}</div><h3>{t}</h3><p className="muted small" style={{ margin: 0 }}>{d}</p></div>
          ))}
        </div>
      </section>

      {!models.length && (
        <section className="section"><div className="card" style={{ textAlign: "center" }}>
          <p className="muted">Today&apos;s models are on their way. Check back soon, or <Link href="/ideas">describe your own idea</Link>.</p>
        </div></section>
      )}

      {[...days.entries()].map(([day, list]) => (
        <section className="section" key={day} style={{ paddingTop: 20, paddingBottom: 20 }}>
          <h2 style={{ fontSize: 22 }}>{dayLabel(day)} <span className="muted small" style={{ fontWeight: 500 }}>· {list.length} model{list.length === 1 ? "" : "s"}</span></h2>
          <div className="grid">
            {list.map((m) => (
              <div className="card product" key={m.id}>
                <img src={img(m.preview_path)} alt={m.title} loading="lazy" />
                <h3>{m.title}</h3>
                {m.description && <p className="muted small">{m.description}</p>}
                {m.product_id && <Link className="btn sm" href="/store">{STORE_FREE ? "Get the free print file" : "Get the print file"}</Link>}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
