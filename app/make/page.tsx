import type { Metadata } from "next";
import ToolGrid from "@/components/ToolGrid";
import Page from "@/components/Page";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import IdeaMatch from "./IdeaMatch";

export const metadata: Metadata = {
  title: "Make it now · Filamint",
  description: "Design a name sign, keyring, box, hook, phone stand, plant pot, coaster or bracket in your own size and see it in 3D straight away.",
};

export default function MakePage() {
  return (
    <Page>
      <VStack gap={2}>
        <Heading level={1}>Make it now</Heading>
        <Text type="large" color="secondary">Type your details and see your design in 3D straight away. No waiting. Save it when you like it, then print it yourself or send it to our printer.</Text>
      </VStack>
      <IdeaMatch />
      <ToolGrid />
    </Page>
  );
}
