import { adminClient } from "@/lib/supabase-server";
import { FREE_CHANGES_PER_DAY } from "@/lib/env";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { Link } from "@astryxdesign/core/Link";
import Page from "@/components/Page";
import ToolGrid from "@/components/ToolGrid";
import ModelCard from "@/components/ModelCard";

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
    <Page gap={10}>
      <Card variant="muted" padding={8}>
        <VStack gap={6} hAlign="center">
          <Badge variant="success" label="New models every day" />
          <VStack gap={3} hAlign="center">
            <Heading level={1} type="display-2" justify="center" textWrap="balance">
              Fresh <span className="fm-accent">3D models</span>, designed every day.
            </Heading>
            <Text type="large" color="secondary" justify="center" textWrap="balance">
              Everything our designers made recently. Like something? Grab the print file. Have your own idea? Describe it, watch your design print on screen, then send it to our printer.
            </Text>
          </VStack>
          <HStack gap={3} wrap="wrap" hAlign="center">
            <Button href="/make" label="Make something now" variant="primary" size="lg" />
            <Button href="/ideas" label="Ask our designer" variant="secondary" size="lg" />
            <Button href="/store" label="Browse print files" variant="ghost" size="lg" />
          </HStack>
          <Text type="supporting" color="secondary" justify="center">
            {FREE_CHANGES_PER_DAY} free designs or changes every day · unlimited for $5 AUD/month
          </Text>
        </VStack>
      </Card>

      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={2}>Ready in seconds</Heading>
          <Text color="secondary">Type your details, see it in 3D straight away, then save it or send it to our printer.</Text>
        </VStack>
        <ToolGrid />
      </VStack>

      <VStack gap={4}>
        <Heading level={2}>Want something one of a kind?</Heading>
        <Grid columns={{ minWidth: 220, repeat: "fit" }} gap={4}>
          {HOW.map(([t, d], i) => (
            <Card key={t} padding={5}>
              <VStack gap={2}>
                <Badge label={String(i + 1).padStart(2, "0")} variant="success" />
                <Text as="h3" type="large" weight="semibold">{t}</Text>
                <Text type="supporting" color="secondary">{d}</Text>
              </VStack>
            </Card>
          ))}
        </Grid>
      </VStack>

      {!models.length && (
        <Card variant="muted" padding={6}>
          <Text color="secondary" justify="center" display="block">
            Today&apos;s models are on their way. Check back soon, or <Link href="/ideas">describe your own idea</Link>.
          </Text>
        </Card>
      )}

      {[...days.entries()].map(([day, list]) => (
        <VStack gap={4} key={day}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Heading level={2}>{dayLabel(day)}</Heading>
            <Badge label={`${list.length} model${list.length === 1 ? "" : "s"}`} />
          </HStack>
          <Grid columns={{ minWidth: 250, repeat: "fill" }} gap={4}>
            {list.map((m) => (
              <ModelCard key={m.id} title={m.title} description={m.description} image={img(m.preview_path)}
                footer={m.product_id ? <Button href="/store" label="Get the print file" variant="primary" size="sm" /> : null} />
            ))}
          </Grid>
        </VStack>
      ))}
    </Page>
  );
}
