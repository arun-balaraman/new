import { notFound, redirect } from "next/navigation";
import { getUser, userClient } from "@/lib/supabase-server";
import { UUID_RE } from "@/lib/security";
import Page from "@/components/Page";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import DesignStudio from "./DesignStudio";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your design · Filamint" };

type Gen = { id: string; revision: number | null; prompt: string | null; status: string };

export default async function DesignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params;
  const { v } = await searchParams;
  if (!UUID_RE.test(id)) notFound();
  const user = await getUser();
  if (!user) redirect(`/login?next=/ideas/${id}`);

  // RLS: only the customer's own idea comes back.
  const { data: req } = await (await userClient()).from("design_requests")
    .select("id,title,designer_note,generations(id,revision,prompt,status)").eq("id", id).maybeSingle();
  if (!req) notFound();
  const gens = ([...(req.generations ?? [])] as Gen[]).sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0));
  const ready = gens.filter((g) => g.status === "succeeded");
  const gen = (v ? ready.find((g) => String(g.revision) === v) : undefined) ?? ready[0];
  const newer = gen && gens[0] && gens[0].id !== gen.id && gens[0].status !== "failed";

  return (
    <Page gap={6}>
      <HStack gap={4} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={1}>
          <Text type="supporting" color="secondary">Your idea{gen ? ` · version ${gen.revision}` : ""}</Text>
          <Heading level={1} wordBreak="break-word">{req.title}</Heading>
        </VStack>
        <Button href="/ideas" label="Back to your ideas" variant="ghost" size="sm" />
      </HStack>
      {req.designer_note && <Banner status="success" title={`Note from our designer: ${req.designer_note}`} />}
      {newer && <Banner status="info" title="A newer version of this idea is being designed. This is the last finished one." />}
      {gen ? (
        <DesignStudio generationId={gen.id} title={req.title} revision={gen.revision ?? 1} />
      ) : (
        <Card padding={6} variant="muted">
          <VStack gap={3}>
            <Text>Your design isn&apos;t ready yet. The countdown on Your ideas shows when to expect it.</Text>
            <Button href="/ideas" label="See the countdown" variant="primary" />
          </VStack>
        </Card>
      )}
    </Page>
  );
}
