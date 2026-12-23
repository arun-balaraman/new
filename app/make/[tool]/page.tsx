import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase-server";
import { cleanParams, toolById } from "@/lib/instant/tools";
import Page from "@/components/Page";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import Maker from "./Maker";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }): Promise<Metadata> {
  const tool = toolById((await params).tool);
  return tool ? { title: `${tool.name} maker · Filamint`, description: tool.blurb } : {};
}

export default async function ToolPage({ params, searchParams }: { params: Promise<{ tool: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tool = toolById((await params).tool);
  if (!tool) notFound();
  const user = await getUser().catch(() => null);
  return (
    <Page gap={6}>
      <HStack gap={3} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={1}>
          <Heading level={1}>{tool.name}</Heading>
          <Text color="secondary">{tool.blurb}</Text>
        </VStack>
        <Button href="/make" label="← All tools" variant="ghost" size="sm" />
      </HStack>
      <Maker toolId={tool.id} initial={cleanParams(tool, await searchParams)} signedIn={!!user} />
    </Page>
  );
}
