import { useCallback, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ScrollView } from "@/components/ui/scroll-view";
import { openExternalUrl } from "@/utils/open-external-url";
import { DocComments } from "./doc-comments";
import { useDoc } from "./use-doc";
import { DocHighlightStyle, useDocAnchors } from "./doc-anchors";

const ThemedSpinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** A published doc and its comments; the same view in a workspace tab and on `/docs/<id>`. */
export function DocView({ serverId, docId }: { serverId: string; docId: string }) {
  const { t } = useTranslation();
  const query = useDoc(serverId, docId);
  const doc = query.data?.doc ?? null;
  const markdownRef = useRef<View>(null);
  const quotes = useMemo(
    () =>
      (doc?.comments ?? []).flatMap((c) =>
        c.quote !== null && c.resolvedAt === null ? [{ id: c.id, quote: c.quote }] : [],
      ),
    [doc?.comments],
  );
  const anchors = useDocAnchors(markdownRef, quotes);
  const url = query.data?.url ?? null;
  const openInBrowser = useCallback(() => {
    if (url) void openExternalUrl(url);
  }, [url]);

  // A failed refetch keeps the doc already on screen; only a first load shows its error.
  if (!query.data) {
    return query.error ? (
      <Text style={styles.state}>{query.error.message}</Text>
    ) : (
      <View style={styles.centered}>
        <ThemedSpinner />
      </View>
    );
  }
  if (!doc) {
    return <Text style={styles.state}>{t("docs.notFound")}</Text>;
  }
  return (
    <ScrollView style={styles.scroll} testID="doc-view">
      {/* Unistyles applies `style`, not `contentContainerStyle`: the page is an inner View. The
          title is the doc's own heading, so the header carries only its version and link. */}
      <DocHighlightStyle />
      <View style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.meta}>{t("docs.version", { version: doc.version })}</Text>
          {url ? (
            <Button variant="ghost" size="sm" onPress={openInBrowser}>
              {t("docs.openInBrowser")}
            </Button>
          ) : null}
        </View>
        <View ref={markdownRef}>
          <MarkdownRenderer text={doc.markdown} selectable />
        </View>
        <DocComments
          serverId={serverId}
          docId={docId}
          comments={doc.comments}
          viewerId={query.data.viewerId}
          anchors={anchors}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  scroll: {
    flex: 1,
  },
  page: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[6],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  meta: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  state: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    padding: theme.spacing[6],
  },
}));
