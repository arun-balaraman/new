import { TOOLS } from "@/lib/instant/tools";
import { Grid } from "@astryxdesign/core/Grid";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { VStack } from "@astryxdesign/core/VStack";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { Text } from "@astryxdesign/core/Text";

export default function ToolGrid() {
  return (
    <Grid columns={{ minWidth: 220, repeat: "fill" }} gap={4}>
      {TOOLS.map((t) => (
        <ClickableCard key={t.id} href={`/make/${t.id}`} label={`Make a ${t.name.toLowerCase()}`} padding={0}>
          <VStack gap={0}>
            <AspectRatio ratio={4 / 3}>
              <img className="fm-cover" src={`/instant/previews/${t.id}.jpg`} alt="" width={640} height={480} loading="lazy" />
            </AspectRatio>
            <VStack gap={1} padding={4}>
              <Text as="h3" type="large" weight="semibold">{t.name}</Text>
              <Text type="supporting" color="secondary">{t.blurb}</Text>
            </VStack>
          </VStack>
        </ClickableCard>
      ))}
    </Grid>
  );
}
