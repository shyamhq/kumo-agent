import { FileText } from "lucide-react-native";
import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { PublishedDoc } from "@getpaseo/protocol/paseo-tool-presentation/index";
import { Button } from "@/components/ui/button";
import { openExternalUrl } from "@/utils/open-external-url";

const ThemedFileText = withUnistyles(FileText, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** What a publish_doc call shows in the chat: the doc, to open beside the chat or in a browser. */
export function DocCard({
  doc,
  onOpen,
}: {
  doc: PublishedDoc;
  /** Opens the doc in a tab beside the chat; absent where the chat has no workspace. */
  onOpen?: (docId: string) => void;
}) {
  const { t } = useTranslation();
  const url = doc.url;
  const open = useCallback(() => onOpen?.(doc.docId), [onOpen, doc.docId]);
  const openInBrowser = useCallback(() => {
    if (url) void openExternalUrl(url);
  }, [url]);
  return (
    <View style={styles.card} testID="doc-card">
      <ThemedFileText size={16} />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>
          {doc.title}
        </Text>
        <Text style={styles.meta}>{t("docs.version", { version: doc.version })}</Text>
      </View>
      {onOpen ? (
        <Button size="sm" onPress={open}>
          {t("docs.open")}
        </Button>
      ) : null}
      {url ? (
        <Button variant="ghost" size="sm" onPress={openInBrowser}>
          {t("docs.openInBrowser")}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    marginVertical: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  text: {
    flex: 1,
    gap: theme.spacing[1],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  meta: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
