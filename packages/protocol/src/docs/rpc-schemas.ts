import { z } from "zod";
import { DocCommentOpSchema, DocIdSchema, DocPersonSchema, DocSchema } from "./types.js";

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
  // Everyone who has opened a doc on this computer, the viewer included: who `@` offers.
  // Defaulted so an app reading an older daemon still parses.
  people: z.array(DocPersonSchema).default([]),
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

// Asks the doc's agent (the one that last published it) to answer the threads waiting on it.
export const DocsSendToAgentRequestSchema = z.object({
  type: z.literal("docs.send_to_agent.request"),
  requestId: z.string(),
  docId: DocIdSchema,
});

export const DocsSendToAgentResponseSchema = z.object({
  type: z.literal("docs.send_to_agent.response"),
  payload: z.object({
    requestId: z.string(),
    // The agent the request went to; null when it could not be sent.
    agentId: z.string().nullable(),
    error: z.string().nullable(),
  }),
});
export type DocsSendToAgentPayload = z.infer<typeof DocsSendToAgentResponseSchema>["payload"];
