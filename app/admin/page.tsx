import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { adminClient } from "@/lib/supabase-server";
import Page from "@/components/Page";
import { Grid } from "@astryxdesign/core/Grid";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import AdminPanel from "./AdminPanel";

export const dynamic = "force-dynamic";

export default async function Admin() {
  if (!(await requireAdmin())) notFound(); // hide the page entirely from non-admins
  const db = adminClient();
  const { data: products } = await db.from("products").select("id,title,price_cents,published,created_at").order("created_at", { ascending: false });
  const { count: sales } = await db.from("purchases").select("id", { count: "exact", head: true });
  const { count: subs } = await db.from("profiles").select("id", { count: "exact", head: true }).eq("subscription_status", "active");
  const { count: users } = await db.from("profiles").select("id", { count: "exact", head: true });
  const stats: [string, number][] = [["Users", users ?? 0], ["Active subscribers", subs ?? 0], ["Files sold", sales ?? 0]];
  return (
    <Page>
      <Heading level={1}>Admin</Heading>
      <Grid columns={{ minWidth: 200, repeat: "fit" }} gap={4}>
        {stats.map(([label, n]) => (
          <Card key={label} padding={5}>
            <VStack gap={1}>
              <Text type="supporting" color="secondary">{label}</Text>
              <Text type="display-2" hasTabularNumbers>{n}</Text>
            </VStack>
          </Card>
        ))}
      </Grid>
      <AdminPanel products={products ?? []} />
    </Page>
  );
}
