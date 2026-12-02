import { z } from "zod";

export const DOC_ID_PATTERN = /^[A-Za-z0-9_-]{8}$/;
// Fits the OpenCode bridge's 1 MiB request cap even as 3-byte characters (bridge.ts MAX_REQUEST_BYTES).
export const MAX_DOC_MARKDOWN_CHARS = 300_000;
export const MAX_DOC_COMMENT_CHARS = 10_000;

export const DocIdSchema = z.string().regex(DOC_ID_PATTERN, "Not a doc id");

export const DocCommentSchema = z.object({
  id: z.string(),
  // A reply's root comment; null for a root. Replies are one level deep.
  parentId: z.string().nullable(),
  author: z.object({ id: z.string(), name: z.string() }),
  body: z.string(),
  // The exact text the comment is about; null for a comment on the whole doc.
  quote: z.string().nullable(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type DocComment = z.infer<typeof DocCommentSchema>;

export const DocSchema = z.object({
  id: DocIdSchema,
  title: z.string(),
  // Counts publishes. Old versions are not kept: a comment keeps its quote instead.
  version: z.number().int().positive(),
  // The agent that published last, so a later "send to agent" knows where to go.
  agentId: z.string(),
  workspaceId: z.string().nullable(),
  updatedAt: z.string(),
  markdown: z.string(),
  comments: z.array(DocCommentSchema),
});
export type Doc = z.infer<typeof DocSchema>;

/** What publish_doc returns: the server's output schema and what the chat card reads. */
export const PublishDocResultSchema = z.object({
  docId: DocIdSchema,
  version: z.number().int().positive(),
  // Where people open it in a browser; null off Kumo.
  url: z.string().nullable(),
});
export type PublishDocResult = z.infer<typeof PublishDocResultSchema>;

export const DocCommentOpSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("add"),
    body: z.string().trim().min(1).max(MAX_DOC_COMMENT_CHARS),
    quote: z.string().min(1).max(MAX_DOC_COMMENT_CHARS).nullable(),
    parentId: z.string().nullable(),
  }),
  z.object({ kind: z.literal("resolve"), commentId: z.string(), resolved: z.boolean() }),
  z.object({ kind: z.literal("delete"), commentId: z.string() }),
]);
export type DocCommentOp = z.infer<typeof DocCommentOpSchema>;
