import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MoreHorizontal, Trash2 } from "lucide-react-native";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { DocComment, DocCommentOp, DocPerson } from "@getpaseo/protocol/docs/types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormTextInput } from "@/components/ui/form-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { isNative } from "@/constants/platform";
import { useMentionPicker } from "@/hooks/use-mention-picker";
import type { Theme } from "@/styles/theme";
import { confirmDialog } from "@/utils/confirm-dialog";
import { splitMentions } from "@/utils/person-mentions";
import { formatMessageTimestamp } from "@/utils/time";
import { ScrollView } from "@/components/ui/scroll-view";
import type { DocAnchors, DocCompose } from "./doc-anchors";
import { useDocComment } from "./use-doc";

// Static, so a plain object: FormTextInput rebuilds its style from enumerable keys, and a
// StyleSheet style on web keeps its values non-enumerable, so they would not arrive.
const INPUT_STYLE = { alignSelf: "stretch", minHeight: 72, textAlignVertical: "top" } as const;

/** Sends one change; resolves to the error to show where it was made, or null once the daemon took it. */
type SendOp = (op: DocCommentOp) => Promise<string | null>;

function useSendOp(serverId: string, docId: string): { send: SendOp; pending: boolean } {
  const { mutateAsync, isPending } = useDocComment(serverId, docId);
  const send = useCallback<SendOp>(
    (op) =>
      mutateAsync(op).then(
        () => null,
        (error: Error) => error.message,
      ),
    [mutateAsync],
  );
  return { send, pending: isPending };
}

/**
 * The rail's threads. Open ones: whole-doc comments first, then in the order their quotes appear
 * in the doc (`order`), then those whose quote is gone. Resolved ones apart, oldest first.
 */
export function railThreads(
  comments: readonly DocComment[],
  order: readonly string[],
): { open: DocComment[]; resolved: DocComment[] } {
  const rank = new Map(order.map((id, i) => [id, i]));
  const place = (c: DocComment) => (c.quote === null ? -1 : (rank.get(c.id) ?? order.length));
  const roots = comments.filter((c) => c.parentId === null);
  return {
    open: roots.filter((c) => c.resolvedAt === null).sort((a, b) => place(a) - place(b)),
    resolved: roots.filter((c) => c.resolvedAt !== null),
  };
}

interface DocRailProps {
  serverId: string;
  docId: string;
  comments: readonly DocComment[];
  viewerId: string;
  /** Who `@` offers, and whose names draw as mentions. */
  people: readonly DocPerson[];
  anchors: DocAnchors;
  onClose: () => void;
}

/** Every thread on a doc, beside it, and a box for a comment on the whole doc. */
export function DocRail({
  serverId,
  docId,
  comments,
  viewerId,
  people,
  anchors,
  onClose,
}: DocRailProps) {
  const { t } = useTranslation();
  const { send, pending } = useSendOp(serverId, docId);
  const [error, setError] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const toggleResolved = useCallback(() => setShowResolved((shown) => !shown), []);
  const addComment = useCallback(
    async (body: string) => {
      const failure = await send({ kind: "add", body, quote: null, parentId: null });
      setError(failure);
      return failure === null;
    },
    [send],
  );
  const { open, resolved } = useMemo(
    () => railThreads(comments, anchors.order),
    [comments, anchors.order],
  );
  const thread = (root: DocComment) => (
    <Thread
      key={root.id}
      root={root}
      replies={comments.filter((c) => c.parentId === root.id)}
      viewerId={viewerId}
      people={people}
      earlierVersion={anchors.orphanIds.has(root.id)}
      active={anchors.activeId === root.id}
      onActivate={anchors.activate}
      send={send}
      pending={pending}
    />
  );

  return (
    <ScrollView style={styles.rail} testID="doc-rail">
      <View style={styles.railContent}>
        <View style={styles.railHeader}>
          <Text style={styles.heading}>{t("docs.commentsCount", { count: open.length })}</Text>
          <Button variant="ghost" size="sm" onPress={onClose}>
            {t("common.actions.close")}
          </Button>
        </View>
        <CommentBox
          people={people}
          placeholder={t("docs.commentOnDoc")}
          submitLabel={t("docs.comment")}
          pending={pending}
          onSubmit={addComment}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {open.map(thread)}
        {resolved.length > 0 ? (
          <Button variant="ghost" size="sm" style={styles.inlineAction} onPress={toggleResolved}>
            {t("docs.resolvedCount", { count: resolved.length })}
          </Button>
        ) : null}
        {showResolved ? resolved.map(thread) : null}
      </View>
    </ScrollView>
  );
}

/** A box for a new comment on the selected text, opened right under it. */
export function DocPopover({
  serverId,
  docId,
  compose,
  people,
  onClose,
}: {
  serverId: string;
  docId: string;
  compose: DocCompose;
  people: readonly DocPerson[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { send, pending } = useSendOp(serverId, docId);
  const [error, setError] = useState<string | null>(null);
  const position = useMemo(() => ({ top: compose.top, left: compose.left }), [compose]);
  const addComment = useCallback(
    async (body: string) => {
      const failure = await send({ kind: "add", body, quote: compose.quote, parentId: null });
      setError(failure);
      if (failure) return false;
      onClose();
      return true;
    },
    [send, compose.quote, onClose],
  );
  return (
    <View style={[styles.popover, position]} testID="doc-popover">
      <Text style={styles.quote} numberOfLines={3}>
        “{compose.quote}”
      </Text>
      <CommentBox
        autoFocus
        people={people}
        placeholder={t("docs.commentOnSelection")}
        submitLabel={t("docs.comment")}
        pending={pending}
        onSubmit={addComment}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function Thread({
  root,
  replies,
  viewerId,
  people,
  earlierVersion,
  active,
  onActivate,
  send,
  pending,
}: {
  root: DocComment;
  replies: readonly DocComment[];
  viewerId: string;
  people: readonly DocPerson[];
  earlierVersion: boolean;
  active: boolean;
  onActivate: (id: string) => void;
  send: SendOp;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const ref = useRef<View>(null);
  const activate = useCallback(() => onActivate(root.id), [onActivate, root.id]);
  useEffect(() => {
    // Web: bring the card into the rail's view when its highlight is clicked in the doc.
    const node = ref.current as unknown as { scrollIntoView?: (options: object) => void } | null;
    if (active) node?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [active]);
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
    <View
      ref={ref}
      style={[styles.thread, active && styles.active, resolved && styles.resolved]}
      testID="doc-thread"
    >
      {/* The quote takes you to its text in the doc; the rest of the card is for the thread. */}
      {root.quote ? (
        <PressHighlight onPress={activate} accessibilityRole="button">
          <Text style={styles.quote} numberOfLines={3}>
            {earlierVersion ? `${t("docs.earlierVersion")} · ` : ""}“{root.quote}”
          </Text>
        </PressHighlight>
      ) : null}
      {[root, ...replies].map((comment) => (
        <Comment
          key={comment.id}
          comment={comment}
          mine={comment.author.id === viewerId}
          people={people}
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
          people={people}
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
  mine,
  people,
  run,
  pending,
}: {
  comment: DocComment;
  /** The viewer wrote it: it reads "You", and only its author can delete it. */
  mine: boolean;
  people: readonly DocPerson[];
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
      <View style={styles.commentHeader}>
        <Text style={styles.author}>
          {mine ? t("docs.you") : comment.author.name}
          <Text style={styles.meta}> · {formatMessageTimestamp(new Date(comment.createdAt))}</Text>
        </Text>
        {mine ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              hitSlop={8}
              style={moreTriggerStyle}
              accessibilityRole={isNative ? "button" : undefined}
              accessibilityLabel={t("docs.commentActions")}
            >
              {renderMoreIcon}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" width={180}>
              <DropdownMenuItem
                leading={deleteLeading}
                destructive
                status={pending ? "pending" : "idle"}
                onSelect={remove}
              >
                {t("docs.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </View>
      <Text style={styles.body} selectable>
        {splitMentions(comment.body, people).map((part) => (
          <Text key={part.start} style={part.mention ? styles.mention : undefined}>
            {part.text}
          </Text>
        ))}
      </Text>
    </View>
  );
}

const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedTrash = withUnistyles(Trash2);
const MENU_ICON_SIZE = 14;
const deleteLeading = (
  <ThemedTrash
    size={MENU_ICON_SIZE}
    uniProps={(theme: Theme) => ({ color: theme.colors.destructive })}
  />
);

function renderMoreIcon({ hovered }: { hovered?: boolean }) {
  return <ThemedMore size={MENU_ICON_SIZE} uniProps={hovered ? foregroundColor : mutedColor} />;
}

function moreTriggerStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.moreTrigger, hovered && styles.moreTriggerHovered];
}

const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundColor = (theme: Theme) => ({ color: theme.colors.foreground });

function CommentBox({
  autoFocus,
  people,
  placeholder,
  submitLabel,
  pending,
  onSubmit,
}: {
  autoFocus?: boolean;
  people: readonly DocPerson[];
  placeholder: string;
  submitLabel: string;
  pending: boolean;
  onSubmit: (body: string) => Promise<boolean>;
}) {
  const [body, setBody] = useState("");
  const inputRef = useRef<EditingTextInputHandle>(null);
  const picker = useMentionPicker({ inputRef, people, text: body, onTextChange: setBody });
  // The input owns its text; a new reset key clears it once sent, so a failed send keeps it.
  const [sent, setSent] = useState(0);
  const submit = useCallback(async () => {
    // The input's own text, not the copy kept for @: a browser can restore a box's text after a
    // reload without a change event, and what is on screen is what gets sent.
    const text = (inputRef.current?.getText() ?? body).trim();
    if (text === "" || !(await onSubmit(text))) return;
    setBody("");
    setSent((n) => n + 1);
  }, [onSubmit, body]);
  return (
    <View style={styles.box}>
      <FormTextInput
        ref={inputRef}
        multiline
        autoFocus={autoFocus}
        resetKey={sent}
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        initialValue=""
        onChangeText={setBody}
        onSelectionChange={picker.onSelectionChange}
        onKeyPress={picker.onKeyPress}
        style={INPUT_STYLE}
      />
      {picker.list ? <View style={styles.mentions}>{picker.list}</View> : null}
      <Button disabled={pending} onPress={submit}>
        {submitLabel}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  rail: {
    flex: 1,
  },
  railContent: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  railHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 32,
  },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  popover: {
    position: "absolute",
    zIndex: 1,
    width: 320,
    maxWidth: "100%",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.popover,
    ...theme.shadow.md,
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
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  active: {
    borderColor: theme.colors.palette.yellow[400],
  },
  resolved: {
    opacity: 0.6,
  },
  comment: {
    gap: theme.spacing[1],
  },
  commentHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  moreTrigger: {
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.base,
  },
  moreTriggerHovered: {
    backgroundColor: theme.colors.surface2,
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
  mention: {
    color: theme.colors.accent,
    fontWeight: theme.fontWeight.medium,
  },
  mentions: {
    alignSelf: "stretch",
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
