import { redirect } from "next/navigation";
import PayButton from "@/components/PayButton";
import DownloadButton from "@/components/DownloadButton";
import Page from "@/components/Page";
import { getUser, getProfile, isSubscribed, userClient } from "@/lib/supabase-server";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";

export const dynamic = "force-dynamic";

export default async function Account() {
  const user = await getUser();
  if (!user) redirect("/login?next=/account");
  const profile = await getProfile(user.id);
  const sub = isSubscribed(profile);
  const { data: purchases } = await (await userClient()).from("purchases")
    .select("product_id,created_at,products(title)").order("created_at", { ascending: false });

  return (
    <Page width={760}>
      <Heading level={1}>Your account</Heading>
      <Card padding={6}>
        <VStack gap={4}>
          <VStack gap={2}>
            <Text weight="semibold">{user.email}</Text>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text color="secondary">Plan</Text>
              {sub
                ? <Badge variant="success" label={`Unlimited · renews ${profile?.current_period_end ? new Date(profile.current_period_end).toLocaleDateString("en-AU") : ""}`} />
                : <Badge label="Free" />}
              {profile?.subscription_status === "past_due" && <Badge variant="error" label="Payment failed" />}
            </HStack>
          </VStack>
          <HStack gap={3} wrap="wrap" vAlign="start">
            {sub || profile?.stripe_customer_id ? <PayButton variant="secondary" endpoint="/api/billing-portal" label="Manage billing" /> : null}
            {!sub && <Button href="/pricing" label="Upgrade" variant="primary" />}
            <form action="/auth/signout" method="post"><Button type="submit" label="Sign out" variant="ghost" /></form>
          </HStack>
        </VStack>
      </Card>
      <VStack gap={3}>
        <Heading level={2}>Purchased files</Heading>
        <Card padding={purchases?.length ? 2 : 6}>
          {!purchases?.length
            ? <Text color="secondary">No purchases yet. <Link href="/store">Visit the store</Link>.</Text>
            : <List hasDividers>
                {purchases.map((p) => (
                  <Item key={p.product_id} label={(p.products as unknown as { title: string } | null)?.title ?? "File"}
                    description={new Date(p.created_at).toLocaleDateString("en-AU")}
                    endContent={<DownloadButton href={`/api/store/${p.product_id}/download`} />} />
                ))}
              </List>}
        </Card>
      </VStack>
    </Page>
  );
}
