import { safeNext, emailOtpType } from "@/lib/safe-next";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Link } from "@astryxdesign/core/Link";
import Page from "@/components/Page";

export const metadata = { title: "Finish signing in · Filamint" };

// The email link opens this page. Signing in only happens when the person presses the button,
// so link scanners in mail apps (which open links but never press buttons) can't use it up.
// It works in any browser, not just the one where the link was requested.
export default async function Confirm({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const tokenHash = sp.token_hash ?? "";
  return (
    <Page width={480}>
      <Card padding={8} elevation="med">
        <VStack gap={4}>
          <Heading level={1}>Finish signing in</Heading>
          {tokenHash ? (
            <form method="post" action="/auth/confirm/verify">
              <input type="hidden" name="token_hash" value={tokenHash} />
              <input type="hidden" name="type" value={emailOtpType(sp.type)} />
              {sp.next ? <input type="hidden" name="next" value={safeNext(sp.next)} /> : null}
              <VStack gap={4}>
                <Text color="secondary">Press the button to sign in to Filamint.</Text>
                <Button type="submit" label="Sign me in" variant="primary" size="lg" width="100%" />
              </VStack>
            </form>
          ) : (
            <Banner status="error" title={<>This sign-in link is incomplete. <Link href="/login">Get a new link</Link>.</>} />
          )}
        </VStack>
      </Card>
    </Page>
  );
}
