import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openExternalUrl } from "@/utils/open-external-url";
import { threadsNeedingReply } from "@getpaseo/protocol/docs/types";
import { DocPopover, DocRail } from "./doc-rail";
import { useDoc, useSendDocToAgent } from "./use-doc";
import { DocHighlightStyle, useDocAnchors } from "./doc-anchors";

const ThemedSpinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** A published doc with its comments in a rail beside it; the same view in a workspace tab and
 *  on `/docs/<id>`. */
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
  // A phone has no room beside the doc: the rail starts closed there, and replaces the doc when open.
  const compact = useIsCompactFormFactor();
  const [railOpen, setRailOpen] = useState(!compact);
  const { activate } = anchors;
  // Closing lets go of the active thread too, so its highlight opens the rail again.
  const closeRail = useCallback(() => {
    setRailOpen(false);
    activate(null);
  }, [activate]);
  const toggleRail = useCallback(
    () => (railOpen ? closeRail() : setRailOpen(true)),
    [railOpen, closeRail],
  );
  // A highlight clicked while the rail is closed opens it on its thread.
  useEffect(() => {
    if (anchors.activeId) setRailOpen(true);
  }, [anchors.activeId]);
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
  // Who `@` offers: everyone but the viewer.
  const others = query.data.people.filter((p) => p.id !== query.data.viewerId);
  const openCount = doc.comments.filter((c) => c.parentId === null && !c.resolvedAt).length;
  return (
    <View style={styles.row} testID="doc-view">
      {/* The conditional style sits on a View: the app's ScrollView takes only static styles. */}
      <View style={[styles.column, compact && railOpen && styles.hidden]}>
        <ScrollView style={styles.column}>
          {/* Unistyles applies `style`, not `contentContainerStyle`: the page is an inner View. The
            title is the doc's own heading, so the header carries only its version and links. */}
          <DocHighlightStyle />
          <View style={styles.page}>
            <View style={styles.header}>
              <Text style={styles.meta}>{t("docs.version", { version: doc.version })}</Text>
              {url ? (
                <Button variant="ghost" size="sm" onPress={openInBrowser}>
                  {t("docs.openInBrowser")}
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onPress={toggleRail}>
                {t("docs.commentsCount", { count: openCount })}
              </Button>
            </View>
            {/* The popover is positioned against the doc, but sits outside the text anchoring reads. */}
            <View>
              <View ref={markdownRef}>
                <MarkdownRenderer text={doc.markdown} selectable />
              </View>
              {anchors.compose ? (
                <DocPopover
                  key={anchors.compose.quote}
                  serverId={serverId}
                  docId={docId}
                  compose={anchors.compose}
                  people={others}
                  onClose={anchors.closeCompose}
                />
              ) : null}
            </View>
          </View>
        </ScrollView>
        <SendToAgent
          serverId={serverId}
          docId={docId}
          waiting={threadsNeedingReply(doc.comments).length}
        />
      </View>
      {railOpen ? (
        <View style={[styles.side, compact && styles.sideFull]}>
          <DocRail
            serverId={serverId}
            docId={docId}
            comments={doc.comments}
            viewerId={query.data.viewerId}
            people={others}
            anchors={anchors}
            onClose={closeRail}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Floats over the doc while threads wait on the agent. One press asks the doc's agent to answer
 * them; it then reads "Sent" until the count moves, which the agent's replies do.
 */
function SendToAgent({
  serverId,
  docId,
  waiting,
}: {
  serverId: string;
  docId: string;
  waiting: number;
}) {
  const { t } = useTranslation();
  const { mutate, isPending, error, reset } = useSendDocToAgent(serverId, docId);
  // The waiting count since it was sent, followed down as the agent replies: it reads "Sent" until
  // a new comment raises the count, which is new work.
  const [sentCount, setSentCount] = useState<number | null>(null);
  const send = useCallback(
    () => mutate(undefined, { onSuccess: () => setSentCount(waiting) }),
    [mutate, waiting],
  );
  useEffect(() => {
    reset();
    setSentCount((at) => (at === null || waiting > at ? null : waiting));
  }, [waiting, reset]);
  if (waiting === 0) return null;
  const sent = sentCount !== null;
  return (
    <View style={styles.sendToAgent} testID="doc-send-to-agent">
      {error ? <Text style={styles.sendError}>{error.message}</Text> : null}
      <Button disabled={isPending || sent} onPress={send}>
        {sent ? t("docs.sentToAgent") : t("docs.sendToAgent", { count: waiting })}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flex: 1,
    flexDirection: "row",
  },
  column: {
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
  sendToAgent: {
    position: "absolute",
    right: theme.spacing[6],
    bottom: theme.spacing[6],
    alignItems: "flex-end",
    gap: theme.spacing[2],
    maxWidth: 360,
  },
  sendError: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
    textAlign: "right",
  },
  side: {
    width: 320,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.border,
  },
  sideFull: {
    flex: 1,
    width: "auto",
    borderLeftWidth: 0,
  },
  hidden: {
    display: "none",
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
