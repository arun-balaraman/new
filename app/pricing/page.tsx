import PayButton from "@/components/PayButton";
import Page from "@/components/Page";
import { getUser, getProfile, isSubscribed } from "@/lib/supabase-server";
import { SUBSCRIBER_MONTHLY_MODELS } from "@/lib/env";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import { Icon } from "@astryxdesign/core/Icon";

export const dynamic = "force-dynamic";

function Perks({ items }: { items: string[] }) {
  return (
    <List density="compact" edge="flush">
      {items.map((t) => <Item key={t} label={t} labelLines={3} startContent={<Icon icon="check" size="sm" color="success" />} />)}
    </List>
  );
}

export default async function Pricing() {
  const user = await getUser();
  const sub = user ? isSubscribed(await getProfile(user.id)) : false;
  return (
    <Page width={880}>
      <VStack gap={2} hAlign="center">
        <Heading level={1} justify="center">Simple pricing</Heading>
        <Text type="large" color="secondary" justify="center">Start free. Go unlimited when you need more.</Text>
      </VStack>
      <Grid columns={{ minWidth: 300, repeat: "fit" }} gap={5}>
        <Card padding={6}>
          <VStack gap={4} height="100%">
            <Text type="large" weight="semibold">Free</Text>
            <HStack gap={1} vAlign="end"><Text type="display-2">$0</Text></HStack>
            <Perks items={["3 designs or changes every day", "Every idea saved so you can change it later", "STL download, no card needed"]} />
            {!user && <Button href="/login" label="Sign up free" width="100%" />}
          </VStack>
        </Card>
        <Card padding={6} variant="green" elevation="med">
          <VStack gap={4} height="100%">
            <HStack gap={2} hAlign="between" vAlign="center">
              <Text type="large" weight="semibold">Unlimited</Text>
              <Badge variant="success" label="Most popular" />
            </HStack>
            <HStack gap={2} vAlign="end"><Text type="display-2">$5</Text><Text color="secondary">AUD / month</Text></HStack>
            <Perks items={[`Unlimited designs and changes${SUBSCRIBER_MONTHLY_MODELS ? ` (fair use ${SUBSCRIBER_MONTHLY_MODELS} per 30 days)` : ""}`, "Ideas and photo to 3D", "Cancel any time from your account"]} />
            {sub ? <Badge variant="success" label="You're subscribed" />
              : user ? <PayButton endpoint="/api/checkout/subscription" label="Subscribe for $5/month" width="100%" />
              : <Button href="/login?next=/pricing" label="Sign in to subscribe" variant="primary" width="100%" />}
          </VStack>
        </Card>
      </Grid>
      <Text type="supporting" color="secondary" justify="center" display="block">Payments are processed securely by Stripe. We never see or store your card details.</Text>
    </Page>
  );
}
