import { memo, useCallback, useState } from "react";
import { View } from "react-native";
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
        <View style={styles.strip} testID="turn-images">
          {item.images.map((markdown, index) => (
            // The same screenshot twice is the same Markdown; the list never reorders.
            // oxlint-disable-next-line react/no-array-index-key
            <Thumbnails key={index} markdown={markdown} onOpen={setImage} />
          ))}
        </View>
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
  const { t } = useTranslation();
  const label = t("composer.attachments.openImage");
  const { client, workspaceRoot, serverId } = useAssistantFileLinkEnvironment();
  const { imageUrls } = useMarkdownSource(markdown, {
    client: client?.readFile ? { readFile: client.readFile.bind(client) } : undefined,
    workspaceRoot,
    serverId,
  });
  // ponytail: an image that fails to load stays a placeholder; the opened turn says why.
  if (imageUrls.length === 0) {
    return (
      <AttachmentFrame>
        <ThumbnailImage uri={null} />
      </AttachmentFrame>
    );
  }
  return imageUrls.map((uri, index) => (
    // One row can hold the same screenshot twice; the list never reorders.
    // oxlint-disable-next-line react/no-array-index-key
    <Thumbnail key={index} uri={uri} onOpen={onOpen} label={label} />
  ));
}

function Thumbnail({
  uri,
  label,
  onOpen,
}: {
  uri: string;
  label: string;
  onOpen: (source: ImageLightboxSource) => void;
}) {
  const open = useCallback(() => onOpen({ type: "uri", uri }), [onOpen, uri]);
  return (
    <AttachmentFrame onPress={open} accessibilityLabel={label}>
      <ThumbnailImage uri={uri} />
    </AttachmentFrame>
  );
}

const styles = StyleSheet.create((theme) => ({
  strip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
  },
}));
