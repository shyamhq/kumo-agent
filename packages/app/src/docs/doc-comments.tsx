import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { DocComment, DocCommentOp } from "@getpaseo/protocol/docs/types";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { useDocComment } from "./use-doc";
import type { DocAnchors } from "./use-doc-anchors";

const ThemedTextInput = withUnistyles(EditingTextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));

/** Resolves true once the daemon took the change; a failure stays on screen as the error. */
type SendOp = (op: DocCommentOp) => Promise<boolean>;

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
  const mutation = useDocComment(serverId, docId);
  const { mutateAsync } = mutation;
  const send = useCallback<SendOp>(
    (op) =>
      mutateAsync(op).then(
        () => true,
        () => false,
      ),
    [mutateAsync],
  );
  const { selection, clearSelection } = anchors;
  const addComment = useCallback(
    async (body: string) => {
      const sent = await send({ kind: "add", body, quote: selection, parentId: null });
      if (sent) clearSelection();
      return sent;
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
        pending={mutation.isPending}
        onSubmit={addComment}
      />
      {mutation.error ? <Text style={styles.error}>{mutation.error.message}</Text> : null}
      {ordered.map((root) => (
        <Thread
          key={root.id}
          root={root}
          replies={comments.filter((c) => c.parentId === root.id)}
          viewerId={viewerId}
          earlierVersion={anchors.orphanIds.has(root.id)}
          send={send}
          pending={mutation.isPending}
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
  const resolved = root.resolvedAt !== null;
  const toggleReply = useCallback(() => setReplying((open) => !open), []);
  const toggleResolved = useCallback(
    () => void send({ kind: "resolve", commentId: root.id, resolved: !resolved }),
    [send, root.id, resolved],
  );
  const reply = useCallback(
    async (body: string) => {
      const sent = await send({ kind: "add", body, quote: null, parentId: root.id });
      if (sent) setReplying(false);
      return sent;
    },
    [send, root.id],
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
          send={send}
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
          placeholder={t("docs.replyPlaceholder")}
          submitLabel={t("docs.reply")}
          pending={pending}
          onSubmit={reply}
        />
      ) : null}
    </View>
  );
}

function Comment({
  comment,
  canDelete,
  send,
  pending,
}: {
  comment: DocComment;
  canDelete: boolean;
  send: SendOp;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const remove = useCallback(
    () => void send({ kind: "delete", commentId: comment.id }),
    [send, comment.id],
  );
  return (
    <View style={styles.comment}>
      <Text style={styles.author}>
        {comment.author.name}
        <Text style={styles.meta}> · {new Date(comment.createdAt).toLocaleString()}</Text>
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
  // The input owns its text (initialValue); a new key clears it once a comment is sent, so a
  // failed send keeps what was typed.
  const [generation, setGeneration] = useState(0);
  const submit = useCallback(async () => {
    if (!(await onSubmit(body.trim()))) return;
    setBody("");
    setGeneration((g) => g + 1);
  }, [onSubmit, body]);
  return (
    <View style={styles.box}>
      <ThemedTextInput
        key={generation}
        accessibilityLabel={placeholder}
        multiline
        initialValue=""
        onChangeText={setBody}
        placeholder={placeholder}
        style={styles.input}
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
  input: {
    alignSelf: "stretch",
    minHeight: 72,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
    textAlignVertical: "top",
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
    fontSize: theme.fontSize.base,
  },
  inlineAction: {
    alignSelf: "flex-start",
  },
  actions: {
    flexDirection: "row",
    gap: theme.spacing[2],
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
}));
