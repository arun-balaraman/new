import { redirect } from "next/navigation";
import { getUser, userClient } from "@/lib/supabase-server";
import { getQuota, quotaLine } from "@/lib/quota";
import Creator from "./Creator";
import { DESIGN_ENGINE } from "@/lib/env";
import Page from "@/components/Page";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";

export const dynamic = "force-dynamic";

export default async function CreatePage() {
  if (DESIGN_ENGINE !== "meshy") redirect("/ideas");
  const user = await getUser();
  if (!user) redirect("/login?next=/create");
  const quota = await getQuota(user.id);
  // RLS: this query can only ever return the user's own rows.
  const { data: gens } = await (await userClient()).from("generations")
    .select("id,kind,prompt,status,created_at").eq("kind", "image").order("created_at", { ascending: false }).limit(50);

  return (
    <Page gap={6}>
      <HStack gap={4} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={1}>
          <Heading level={1}>Photo to 3D</Heading>
          <Text color="secondary">{quotaLine(quota)} · prefer words? <Link href="/ideas">Describe your idea</Link></Text>
        </VStack>
        {!quota.sub && <Button href="/pricing" label="Go unlimited for $5 AUD/month" size="sm" />}
      </HStack>
      {!quota.sub && <ProgressBar label="Free changes used today" isLabelHidden value={Math.min(quota.used, quota.limit)} max={quota.limit} />}
      <Creator initial={gens ?? []} outOfFree={!quota.sub && quota.left === 0} />
    </Page>
  );
}
