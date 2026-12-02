import { memo, useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Summary } from "lucide-react-native";
import { useDisclosureHold } from "@/agent-stream/disclosure";
import { useAssistantFileLinkEnvironment } from "@/assistant-file-links/provider";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { AttachmentFrame, ThumbnailImage } from "@/components/attachment-pill";
import { useMarkdownSource } from "@/components/markdown/images";
import { ExpandableBadge } from "@/components/message";
import { useOverviewSummaryLabel } from "@/tool-calls/detail-level/overview/label";
import type { TurnSummaryItem } from "@/types/stream";

/**
 * The row a collapsed turn leaves under its user message, styled like a tool-call group.
 * Pressing it opens the turn's rows beneath it. The images it folds show as thumbnails under it.
 */
export const TurnSummaryLine = memo(function TurnSummaryLine({
  item,
  onExpandedChange,
}: {
  item: TurnSummaryItem;
  onExpandedChange: (hostId: string, expanded: boolean) => void;
}) {
  const { t } = useTranslation();
  const label = useOverviewSummaryLabel(item.tools) || t("turnSummary.details");
  const hold = useDisclosureHold();
  const toggle = useCallback(
    () => hold(() => onExpandedChange(item.hostId, !item.expanded)),
    [hold, onExpandedChange, item.expanded, item.hostId],
  );
  const [image, setImage] = useState<ImageLightboxSource | null>(null);
  const closeImage = useCallback(() => setImage(null), []);

  return (
    <View>
      <ExpandableBadge
        testID="turn-summary"
        label={label}
        icon={Summary}
        isExpanded={item.expanded}
        onToggle={toggle}
        borderlessWhenExpanded
      />
      {/* Opened, the turn shows the images themselves. */}
      {item.images && !item.expanded ? (
        <ScrollView horizontal contentContainerStyle={styles.strip} testID="turn-images">
          {item.images.map((markdown) => (
            <Thumbnails key={markdown} markdown={markdown} onOpen={setImage} />
          ))}
        </ScrollView>
      ) : null}
      {image ? <AttachmentLightbox source={image} onClose={closeImage} /> : null}
    </View>
  );
});

/** A folded image row's images, found the way the chat's Markdown finds them. */
function Thumbnails({
  markdown,
  onOpen,
}: {
  markdown: string;
  onOpen: (source: ImageLightboxSource) => void;
}) {
  const { client, workspaceRoot, serverId } = useAssistantFileLinkEnvironment();
  const { imageSources } = useMarkdownSource(markdown, {
    client: client?.readFile ? { readFile: client.readFile.bind(client) } : undefined,
    workspaceRoot,
    serverId,
  });
  // Keyed by the URL each image resolved to; none yet while they load.
  const uris = Object.keys(imageSources);
  if (uris.length === 0) return <ThumbnailImage uri={null} />;
  return uris.map((uri) => <Thumbnail key={uri} uri={uri} onOpen={onOpen} />);
}

function Thumbnail({
  uri,
  onOpen,
}: {
  uri: string;
  onOpen: (source: ImageLightboxSource) => void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen({ type: "uri", uri }), [onOpen, uri]);
  return (
    <AttachmentFrame onPress={open} accessibilityLabel={t("composer.attachments.openImage")}>
      <ThumbnailImage uri={uri} />
    </AttachmentFrame>
  );
}

const styles = StyleSheet.create((theme) => ({
  strip: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
  },
}));
