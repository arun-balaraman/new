import { getUser, userClient } from "@/lib/supabase-server";
import { getQuota, quotaLine } from "@/lib/quota";
import { DESIGN_ETA_MINUTES, FREE_CHANGES_PER_DAY } from "@/lib/env";
import Page from "@/components/Page";
import Notice from "@/components/Notice";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import Ideas, { type DesignRequest } from "./Ideas";

export const dynamic = "force-dynamic";

const EXAMPLES = ["A wall hook shaped like a sleeping cat, with two screw holes", "A desk organiser with 3 pen slots and a phone stand", "A name tag keyring that says MAYA"];

export default async function IdeasPage({ searchParams }: { searchParams: Promise<{ idea?: string }> }) {
  const { idea } = await searchParams;
  const draft = typeof idea === "string" ? idea.slice(0, 600) : "";
  const user = await getUser();
  if (!user) {
    return (
      <Page width={760}>
        <VStack gap={2}>
          <Heading level={1}>Describe your idea, get a 3D design</Heading>
          <Text type="large" color="secondary">Tell us what you want to print. A timer shows when your design will be ready, then you watch it print in 3D, pick colours and send it to our printer.</Text>
        </VStack>
        <Card padding={6} elevation="low">
          <VStack gap={4}>
            <Text weight="semibold">Ideas people send us</Text>
            <VStack gap={2}>{EXAMPLES.map((e) => <Text key={e} color="secondary">“{e}”</Text>)}</VStack>
            {draft && <Text>Your idea: “{draft}”</Text>}
            <Button href={`/login?next=${encodeURIComponent(draft ? `/ideas?idea=${encodeURIComponent(draft)}` : "/ideas")}`} label={`Sign in to start (${FREE_CHANGES_PER_DAY} free a day)`} variant="primary" size="lg" width="100%" />
            <Text type="supporting" color="secondary">In a hurry? <Link href="/make">Name signs, boxes, hooks and more are ready in seconds</Link>.</Text>
          </VStack>
        </Card>
      </Page>
    );
  }

  const quota = await getQuota(user.id);
  // RLS: these queries only ever return the user's own rows.
  const { data, error } = await (await userClient()).from("design_requests")
    .select("id,title,latest_prompt,revision_count,designer_status,designer_note,updated_at,generations(id,revision,prompt,status,created_at)")
    .order("updated_at", { ascending: false }).limit(50);
  const requests = ((data ?? []) as DesignRequest[]).map((r) => ({
    ...r, generations: [...r.generations].sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0)),
  }));

  return (
    <Page width={880} gap={6}>
      <HStack gap={4} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={1}>
          <Heading level={1}>Your ideas</Heading>
          <Text color="secondary">{quotaLine(quota)}</Text>
        </VStack>
        {!quota.sub && <Button href="/pricing" label="Go unlimited for $5 AUD/month" size="sm" />}
      </HStack>
      {!quota.sub && <ProgressBar label="Free changes used today" isLabelHidden value={Math.min(quota.used, quota.limit)} max={quota.limit} />}
      {error && <Notice tone="warning">Ideas aren&apos;t switched on yet. The site owner needs to run the latest database update.</Notice>}
      <Ideas initial={requests} outOfFree={!quota.sub && quota.left === 0} etaMinutes={DESIGN_ETA_MINUTES} draft={draft} />
    </Page>
  );
}
