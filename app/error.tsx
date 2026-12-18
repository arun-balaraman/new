"use client";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
import Page from "@/components/Page";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Page width={640}>
      <VStack gap={3}>
        <Heading level={1}>Something went wrong</Heading>
        <Text color="secondary">This page couldn&apos;t load. Please try again in a moment.</Text>
      </VStack>
      <HStack gap={3} wrap="wrap">
        <Button label="Try again" variant="primary" onClick={reset} />
        <Button label="Home" href="/" />
      </HStack>
      <Text type="supporting" color="secondary">
        Site owner: open <Link href="/api/health" type="supporting">/api/health</Link> to see which setup step is missing.
        {error.digest ? ` Error code ${error.digest} (search for it in Vercel → Logs).` : ""}
      </Text>
    </Page>
  );
}
