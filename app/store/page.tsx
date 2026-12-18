import PayButton from "@/components/PayButton";
import DownloadButton from "@/components/DownloadButton";
import ModelCard from "@/components/ModelCard";
import Notice from "@/components/Notice";
import Page from "@/components/Page";
import { adminClient, getUser } from "@/lib/supabase-server";
import { STORE_FREE } from "@/lib/store";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";

export const dynamic = "force-dynamic";

export default async function Store({ searchParams }: { searchParams: Promise<{ bought?: string }> }) {
  const { bought } = await searchParams;
  const user = await getUser();
  const db = adminClient();
  const { data: products } = await db.from("products")
    .select("id,title,description,price_cents,preview_path").eq("published", true).order("created_at", { ascending: false });
  const owned = new Set<string>();
  if (user) {
    const { data } = await db.from("purchases").select("product_id").eq("user_id", user.id);
    data?.forEach((p) => owned.add(p.product_id));
  }
  const previewUrl = (p: string) => db.storage.from("previews").getPublicUrl(p).data.publicUrl;

  return (
    <Page>
      <VStack gap={2}>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Heading level={1}>Print file store</Heading>
          {!!products?.length && <Badge label={`${products.length} files`} />}
        </HStack>
        <Text type="large" color="secondary">{STORE_FREE
          ? "Tested, ready-to-slice files. Free to download for now, no account needed."
          : "Tested, ready-to-slice files. $2 AUD each, yours to download whenever you like."}</Text>
      </VStack>
      {bought && <Notice tone="success">Thanks! Your file will unlock as soon as payment confirms (usually a few seconds). Refresh if the button hasn&apos;t changed.</Notice>}
      {!products?.length && <Card variant="muted" padding={6}><Text color="secondary">New files are coming soon.</Text></Card>}
      <Grid columns={{ minWidth: 250, repeat: "fill" }} gap={4}>
        {products?.map((p) => (
          <ModelCard key={p.id} title={p.title} description={p.description} image={p.preview_path ? previewUrl(p.preview_path) : null}
            footer={
              <HStack gap={2} hAlign="between" vAlign="center">
                {STORE_FREE ? <Badge label="Free" variant="success" /> : <Text weight="semibold">${(p.price_cents / 100).toFixed(2)} AUD</Text>}
                {STORE_FREE || owned.has(p.id)
                  ? <DownloadButton href={`/api/store/${p.id}/download`} />
                  : <PayButton size="sm" endpoint="/api/checkout/product" body={{ productId: p.id }} label="Buy" />}
              </HStack>
            } />
        ))}
      </Grid>
    </Page>
  );
}
