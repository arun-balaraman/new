import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { Text } from "@astryxdesign/core/Text";
import { Center } from "@astryxdesign/core/Center";

/** Picture-on-top card used by the home gallery and the store. */
export default function ModelCard({ title, description, image, footer }: {
  title: string; description?: string | null; image?: string | null; footer?: React.ReactNode;
}) {
  return (
    <Card padding={0} elevation="low">
      <VStack gap={0} height="100%">
        <AspectRatio ratio={3 / 2}>
          {image
            ? <img className="fm-cover" src={image} alt={title} loading="lazy" />
            : <Center height="100%"><Text type="display-3" color="secondary">🧩</Text></Center>}
        </AspectRatio>
        <VStack gap={2} padding={4} height="100%">
          <Text as="h3" type="large" weight="semibold" maxLines={2}>{title}</Text>
          {description && <Text type="supporting" color="secondary" maxLines={3}>{description}</Text>}
          {footer}
        </VStack>
      </VStack>
    </Card>
  );
}
