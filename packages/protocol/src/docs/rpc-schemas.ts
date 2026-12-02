import { z } from "zod";
import { DocCommentOpSchema, DocIdSchema, DocSchema } from "./types.js";

export const DocsGetDocRequestSchema = z.object({
  type: z.literal("docs.get_doc.request"),
  requestId: z.string(),
  docId: DocIdSchema,
});

export const DocsCommentRequestSchema = z.object({
  type: z.literal("docs.comment.request"),
  requestId: z.string(),
  docId: DocIdSchema,
  op: DocCommentOpSchema,
});

// Both answer with the whole doc: one shape for the app to keep, and a comment change returns
// the comments as they now stand.
const DocsResponsePayloadSchema = z.object({
  requestId: z.string(),
  doc: DocSchema.nullable(),
  // Where people open the doc in a browser; null off Kumo.
  url: z.string().nullable(),
  // Who this connection comments as, so the app offers Delete on that author's comments only.
  viewerId: z.string(),
  error: z.string().nullable(),
});
export type DocsResponsePayload = z.infer<typeof DocsResponsePayloadSchema>;

export const DocsGetDocResponseSchema = z.object({
  type: z.literal("docs.get_doc.response"),
  payload: DocsResponsePayloadSchema,
});

export const DocsCommentResponseSchema = z.object({
  type: z.literal("docs.comment.response"),
  payload: DocsResponsePayloadSchema,
});
