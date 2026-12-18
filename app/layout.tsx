import "./globals.css";
import type { Metadata } from "next";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Center } from "@astryxdesign/core/Center";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { Divider } from "@astryxdesign/core/Divider";
import { VStack } from "@astryxdesign/core/VStack";
import { getUser, getProfile } from "@/lib/supabase-server";
import { DESIGN_ENGINE } from "@/lib/env";
import { Providers } from "./providers";
import SiteNav from "@/components/SiteNav";

export const metadata: Metadata = {
  title: "Filamint: new 3D models every day, and your ideas designed for print",
  description: "See the 3D models we design every day, describe your own idea to get a print-ready design, watch it print in 3D, and send it to our printer.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser().catch(() => null);
  const profile = user ? await getProfile(user.id).catch(() => null) : null;
  return (
    <html lang="en-AU" data-theme="light">
      <body>
        <Providers>
          <AppShell
            height="auto"
            variant="surface"
            topNav={<SiteNav signedIn={!!user} isAdmin={!!profile?.is_admin} showPhoto={DESIGN_ENGINE === "meshy"} />}>
            {children}
            <VStack gap={0}>
              <Divider />
              <Center axis="horizontal">
                <HStack gap={3} wrap="wrap" vAlign="center" width="100%" maxWidth={1120} paddingInline={5} paddingBlock={6}>
                  <Text type="supporting" color="secondary">© {new Date().getFullYear()} Filamint · Prices in AUD incl. GST where applicable</Text>
                  <Link href="/pricing" type="supporting">Pricing</Link>
                  <Link href="/store" type="supporting">Store</Link>
                  <Link href="/print" type="supporting">Your prints</Link>
                </HStack>
              </Center>
            </VStack>
          </AppShell>
        </Providers>
      </body>
    </html>
  );
}
