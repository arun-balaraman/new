"use client";
import { useMemo, useState } from "react";
import { matchIdea, toolHref } from "@/lib/instant/match";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";

/** "What do you want to make?" Points to a tool that can make it now, or on to the designer. */
export default function IdeaMatch() {
  const [idea, setIdea] = useState("");
  const match = useMemo(() => (idea.trim().length > 2 ? matchIdea(idea) : null), [idea]);
  const custom = `/ideas?idea=${encodeURIComponent(idea.trim())}`;
  return (
    <Card padding={6} elevation="low">
      <VStack gap={4}>
        <TextInput label="What do you want to make?" value={idea} onChange={(v) => setIdea(v.slice(0, 600))} placeholder="Name sign for Lily, 18 cm wide" autoComplete="off" size="lg" />
        <HStack gap={3} wrap="wrap" vAlign="center" minHeight={44} aria-live="polite">
          {match ? (
            <>
              <Button href={toolHref(match.tool, match.params)} label={`Make this ${match.tool.name.toLowerCase()} now`} variant="primary" />
              <Button href={custom} label="Ask our designer instead" />
              {!match.exact && <Text type="supporting" color="secondary">For a special shape or character, our designer is the better choice.</Text>}
            </>
          ) : idea.trim().length > 2 ? (
            <>
              <Text type="supporting" color="secondary">No instant tool for that yet, so our designer will make it for you.</Text>
              <Button href={custom} label="Send it to our designer" variant="primary" size="sm" />
            </>
          ) : <Text type="supporting" color="secondary">Type an idea, or pick a tool below.</Text>}
        </HStack>
      </VStack>
    </Card>
  );
}
