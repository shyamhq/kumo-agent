import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { DocComment, DocCommentOp } from "@getpaseo/protocol/docs/types";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { confirmDialog } from "@/utils/confirm-dialog";
import { formatMessageTimestamp } from "@/utils/time";
import type { DocAnchors } from "./doc-anchors";
import { useDocComment } from "./use-doc";

// Static, so a plain object: FormTextInput rebuilds its style from enumerable keys, and a
// StyleSheet style on web keeps its values non-enumerable, so they would not arrive.
const INPUT_STYLE = { alignSelf: "stretch", minHeight: 72, textAlignVertical: "top" } as const;

/** Sends one change; resolves to the error to show where it was made, or null once the daemon took it. */
type SendOp = (op: DocCommentOp) => Promise<string | null>;

interface DocCommentsProps {
  serverId: string;
  docId: string;
  comments: readonly DocComment[];
  viewerId: string;
  anchors: DocAnchors;
}

/** Threads on a doc, open ones first, and a box for a new comment on the selection or the doc. */
export function DocComments({ serverId, docId, comments, viewerId, anchors }: DocCommentsProps) {
  const { t } = useTranslation();
  const { mutateAsync, isPending } = useDocComment(serverId, docId);
  const send = useCallback<SendOp>(
    (op) =>
      mutateAsync(op).then(
        () => null,
        (error: Error) => error.message,
      ),
    [mutateAsync],
  );
  const [error, setError] = useState<string | null>(null);
  const { selection, clearSelection } = anchors;
  const addComment = useCallback(
    async (body: string) => {
      const failure = await send({ kind: "add", body, quote: selection, parentId: null });
      setError(failure);
      if (failure) return false;
      clearSelection();
      return true;
    },
    [send, selection, clearSelection],
  );
  const roots = comments.filter((c) => c.parentId === null);
  const ordered = [...roots.filter((c) => !c.resolvedAt), ...roots.filter((c) => c.resolvedAt)];

  return (
    <View style={styles.section} testID="doc-comments">
      <Text style={styles.heading}>{t("docs.comments")}</Text>
      {selection ? (
        <View style={styles.quoteRow}>
          <Text style={styles.quote} numberOfLines={3}>
            “{selection}”
          </Text>
          <Button variant="ghost" size="sm" onPress={clearSelection}>
            {t("docs.clearSelection")}
          </Button>
        </View>
      ) : null}
      <CommentBox
        placeholder={selection ? t("docs.commentOnSelection") : t("docs.commentOnDoc")}
        submitLabel={t("docs.comment")}
        pending={isPending}
        onSubmit={addComment}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {ordered.map((root) => (
        <Thread
          key={root.id}
          root={root}
          replies={comments.filter((c) => c.parentId === root.id)}
          viewerId={viewerId}
          earlierVersion={anchors.orphanIds.has(root.id)}
          send={send}
          pending={isPending}
        />
      ))}
    </View>
  );
}

function Thread({
  root,
  replies,
  viewerId,
  earlierVersion,
  send,
  pending,
}: {
  root: DocComment;
  replies: readonly DocComment[];
  viewerId: string;
  earlierVersion: boolean;
  send: SendOp;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const [replying, setReplying] = useState(false);
  // Shown in the thread whose reply, resolve or delete failed.
  const [error, setError] = useState<string | null>(null);
  const resolved = root.resolvedAt !== null;
  const run = useCallback(
    async (op: DocCommentOp) => {
      const failure = await send(op);
      setError(failure);
      return failure === null;
    },
    [send],
  );
  const toggleReply = useCallback(() => setReplying((open) => !open), []);
  const toggleResolved = useCallback(
    () => void run({ kind: "resolve", commentId: root.id, resolved: !resolved }),
    [run, root.id, resolved],
  );
  const reply = useCallback(
    async (body: string) => {
      const sent = await run({ kind: "add", body, quote: null, parentId: root.id });
      if (sent) setReplying(false);
      return sent;
    },
    [run, root.id],
  );
  return (
    <View style={[styles.thread, resolved && styles.resolved]} testID="doc-thread">
      {root.quote ? (
        <Text style={styles.quote} numberOfLines={3}>
          {earlierVersion ? `${t("docs.earlierVersion")} · ` : ""}“{root.quote}”
        </Text>
      ) : null}
      {[root, ...replies].map((comment) => (
        <Comment
          key={comment.id}
          comment={comment}
          canDelete={comment.author.id === viewerId}
          run={run}
          pending={pending}
        />
      ))}
      <View style={styles.actions}>
        <Button variant="ghost" size="sm" onPress={toggleReply}>
          {t("docs.reply")}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onPress={toggleResolved}>
          {resolved ? t("docs.reopen") : t("docs.resolve")}
        </Button>
      </View>
      {replying ? (
        <CommentBox
          placeholder={t("docs.reply")}
          submitLabel={t("docs.reply")}
          pending={pending}
          onSubmit={reply}
        />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function Comment({
  comment,
  canDelete,
  run,
  pending,
}: {
  comment: DocComment;
  canDelete: boolean;
  run: (op: DocCommentOp) => Promise<boolean>;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const remove = useCallback(async () => {
    // Deleting a thread's first comment deletes every reply in it, whoever wrote them.
    const confirmed = await confirmDialog({
      title: t("docs.deleteTitle"),
      message: t("docs.deleteMessage"),
      confirmLabel: t("docs.delete"),
      cancelLabel: t("common.actions.cancel"),
      destructive: true,
    });
    if (confirmed) await run({ kind: "delete", commentId: comment.id });
  }, [run, comment.id, t]);
  return (
    <View style={styles.comment}>
      <Text style={styles.author}>
        {comment.author.name}
        <Text style={styles.meta}> · {formatMessageTimestamp(new Date(comment.createdAt))}</Text>
      </Text>
      <Text style={styles.body} selectable>
        {comment.body}
      </Text>
      {canDelete ? (
        <Button
          variant="ghost"
          size="sm"
          style={styles.inlineAction}
          disabled={pending}
          onPress={remove}
        >
          {t("docs.delete")}
        </Button>
      ) : null}
    </View>
  );
}

function CommentBox({
  placeholder,
  submitLabel,
  pending,
  onSubmit,
}: {
  placeholder: string;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: string) => Promise<boolean>;
}) {
  const [body, setBody] = useState("");
  // The input owns its text; a new reset key clears it once sent, so a failed send keeps it.
  const [sent, setSent] = useState(0);
  const submit = useCallback(async () => {
    if (!(await onSubmit(body.trim()))) return;
    setBody("");
    setSent((n) => n + 1);
  }, [onSubmit, body]);
  return (
    <View style={styles.box}>
      <FormTextInput
        multiline
        resetKey={sent}
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        initialValue=""
        onChangeText={setBody}
        style={INPUT_STYLE}
      />
      <Button disabled={pending || body.trim() === ""} onPress={submit}>
        {submitLabel}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    gap: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[6],
  },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  quoteRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  quote: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontStyle: "italic",
  },
  box: {
    gap: theme.spacing[2],
    alignItems: "flex-end",
  },
  thread: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  resolved: {
    opacity: 0.6,
  },
  comment: {
    gap: theme.spacing[1],
  },
  author: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  meta: {
    color: theme.colors.foregroundMuted,
    fontWeight: theme.fontWeight.normal,
  },
  body: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
  },
  inlineAction: {
    alignSelf: "flex-start",
  },
  actions: {
    flexDirection: "row",
    gap: theme.spacing[2],
  },
  error: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
  },
}));
