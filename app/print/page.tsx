import { getUser, userClient } from "@/lib/supabase-server";
import { PRINT_PRICING } from "@/lib/print-pricing";
import Page from "@/components/Page";
import Notice from "@/components/Notice";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import PrintOrders, { type PrintOrder } from "./PrintOrders";

export const dynamic = "force-dynamic";

export const metadata = { title: "3D Print as a Service (3DPAS) · Filamint" };

const HOW = [
  ["Upload your model", "STL, 3MF or OBJ, up to 50 MB. You get a rough price straight away for STL files."],
  ["Pick your colours", "Up to 4 PETG colours. Tell us which part goes in which colour."],
  ["We slice it", "Your file goes through Bambu Studio on our Bambu Lab printer's settings, so the quote uses the real filament and print time."],
  ["Pay and we print", "Accept the quote, pay securely with Stripe, and we print, check and send it."],
];

export default async function PrintPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const { paid } = await searchParams;
  const user = await getUser();
  const intro = (
    <>
      <VStack gap={2}>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Heading level={1}>3D Print as a Service</Heading>
          <Badge label="3DPAS" variant="green" />
        </HStack>
        <Text type="large" color="secondary">Have a 3D model? Send it to us and we&apos;ll print it in PETG on a Bambu Lab printer. Your price comes from slicing your actual file, so you only pay for the filament and printer time it really needs.</Text>
      </VStack>
      <Grid columns={{ minWidth: 220, repeat: "fit" }} gap={4}>
        {HOW.map(([t, d], i) => (
          <Card key={t} padding={5} variant="muted">
            <VStack gap={2}>
              <Badge label={`Step ${i + 1}`} variant="success" />
              <Text as="h3" type="large" weight="semibold">{t}</Text>
              <Text type="supporting" color="secondary">{d}</Text>
            </VStack>
          </Card>
        ))}
      </Grid>
    </>
  );

  if (!user) {
    return (
      <Page>
        {intro}
        <Card padding={6} maxWidth={560} elevation="low">
          <VStack gap={3}>
            <Heading level={2}>Get a quote</Heading>
            <Text color="secondary">Sign in so we can save your file and send you the quote. Printing starts at ${PRINT_PRICING.minimumOrder.toFixed(2)} AUD, plus ${PRINT_PRICING.postage.toFixed(2)} flat postage.</Text>
            <Button href="/login?next=/print" label="Sign in to upload your model" variant="primary" width="100%" />
          </VStack>
        </Card>
      </Page>
    );
  }

  // RLS: only the customer's own orders come back.
  const { data, error } = await (await userClient()).from("print_orders")
    .select("id,file_name,colours,quantity,notes,est_grams,est_cents,status,sliced_grams,sliced_seconds,plates,shop_note,price_cents,quoted_at,paid_at,created_at,updated_at")
    .order("created_at", { ascending: false }).limit(50);

  return (
    <Page>
      {intro}
      {paid && <Notice tone="success">Thanks, your payment went through. We&apos;ll start printing soon and keep this page updated.</Notice>}
      {error && <Notice tone="warning">Print orders aren&apos;t switched on yet. The site owner needs to run the 003 database update.</Notice>}
      <PrintOrders initial={(data ?? []) as PrintOrder[]} />
    </Page>
  );
}
