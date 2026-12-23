import { Center } from "@astryxdesign/core/Center";
import { VStack } from "@astryxdesign/core/VStack";

/** Centered page column with the site's standard width and spacing. */
export default function Page({ children, width = 1120, gap = 8 }: { children: React.ReactNode; width?: number; gap?: 4 | 6 | 8 | 10 }) {
  return (
    <Center axis="horizontal">
      <VStack gap={gap} width="100%" maxWidth={width} paddingInline={5} paddingBlock={10}>
        {children}
      </VStack>
    </Center>
  );
}
