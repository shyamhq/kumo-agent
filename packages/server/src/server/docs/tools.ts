import { z } from "zod";
import {
  DocIdSchema,
  MAX_DOC_COMMENT_CHARS,
  MAX_DOC_MARKDOWN_CHARS,
  PublishDocResultSchema,
  type Doc,
  type DocPerson,
  type PublishDocResult,
  AGENT_AUTHOR_PREFIX,
  threadsNeedingReply,
} from "@getpaseo/protocol/docs/types";
import { AGENT_PROVIDER_DEFINITIONS } from "@getpaseo/protocol/provider-manifest";
import {
  PaseoToolInputError,
  type PaseoToolConfig,
  type PaseoToolExecutionContext,
  type PaseoToolResult,
} from "../agent/tools/types.js";
import { ensureValidJson } from "../json-utils.js";
import { DocStore, docUrl } from "./store.js";

export interface RegisterDocToolsOptions {
  registerTool: (
    name: string,
    config: PaseoToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tool inputs are validated by the catalog before execution.
    handler: (input: any, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>,
  ) => void;
  paseoHome: string;
  // Resolved per call: the catalog is built before its agent exists (and once, callerless, for
  // OpenCode's shared tool list).
  resolveCallerAgent: () => { id: string; workspaceId?: string; provider: string } | null;
}

export function registerDocTools({
  registerTool,
  paseoHome,
  resolveCallerAgent,
}: RegisterDocToolsOptions) {
  const docs = new DocStore(paseoHome);
  const caller = (tool: string) => {
    const agent = resolveCallerAgent();
    if (!agent) throw new PaseoToolInputError(`${tool} is only available to agents`);
    return agent;
  };
  registerTool(
    "publish_doc",
    {
      title: "Publish doc",
      description:
        "Publish a document for the user to read and comment on: a plan, report, design note or review meant to be read in full rather than skimmed in chat. It shows in the chat as a card the user opens beside the conversation or in a browser. Write complete Markdown; headings, lists, tables and mermaid diagrams render. Omit docId to create a doc; pass a docId you got back to publish a revised version at the same URL. Don't publish short answers, or content the user asked you to write into the project.",
      inputSchema: {
        title: z.string().trim().min(1).max(200),
        markdown: z.string().min(1).max(MAX_DOC_MARKDOWN_CHARS),
        docId: DocIdSchema.optional().describe("A docId from an earlier publish_doc call."),
      },
      outputSchema: PublishDocResultSchema.shape,
    },
    async (args: { title: string; markdown: string; docId?: string }) => {
      const agent = caller("publish_doc");
      const doc = await docs.publish({
        ...args,
        agentId: agent.id,
        workspaceId: agent.workspaceId ?? null,
      });
      const result: PublishDocResult = {
        docId: doc.id,
        version: doc.version,
        url: docUrl(doc.id),
      };
      return toolResult(result);
    },
  );

  registerTool(
    "read_doc",
    {
      title: "Read doc",
      description:
        "Read a published doc as it stands now: its Markdown and every comment thread on it, each with the text it quotes, whether it is resolved, and needsReply when its last comment is a person's. When asked to check the new comments on a doc: read it, answer each needsReply thread with reply_doc_comment, publish_doc a revision with the same docId if a comment asks for a change, then tell the user in a line or two what you answered or changed.",
      inputSchema: {
        docId: DocIdSchema.describe(
          "The doc's id: from publish_doc, or the doc attached to a request.",
        ),
      },
    },
    async (args: { docId: string }) => {
      caller("read_doc");
      const doc = await docs.read(args.docId);
      if (!doc) throw new PaseoToolInputError(`No doc ${args.docId}`);
      return toolResult(readable(doc));
    },
  );

  registerTool(
    "reply_doc_comment",
    {
      title: "Reply to doc comment",
      description:
        "Reply in a comment thread on a published doc, as yourself. Answer the question or say what you changed; people see it in the thread at once.",
      inputSchema: {
        docId: DocIdSchema,
        threadId: z.string().min(1).describe("A thread's id from read_doc."),
        body: z.string().trim().min(1).max(MAX_DOC_COMMENT_CHARS),
      },
    },
    async (args: { docId: string; threadId: string; body: string }) => {
      const agent = caller("reply_doc_comment");
      const doc = await docs.comment(
        args.docId,
        { kind: "add", body: args.body, quote: null, parentId: args.threadId },
        agentAuthor(agent),
      );
      const reply = doc.comments.at(-1);
      return toolResult({ docId: doc.id, threadId: args.threadId, commentId: reply?.id ?? null });
    },
  );
}

/** An agent signs its replies with its provider's name ("Claude"), or its id for a provider Kumo
 *  does not ship; an `agent:` id never matches a person's, so nobody else can delete the reply. */
function agentAuthor(agent: { id: string; provider: string }): DocPerson {
  const name =
    AGENT_PROVIDER_DEFINITIONS.find((d) => d.id === agent.provider)?.label ?? agent.provider;
  return { id: `${AGENT_AUTHOR_PREFIX}${agent.id}`, name };
}

/** A doc as an agent reads it: the text, then each thread with its replies in order. */
function readable(doc: Doc) {
  const comment = (c: Doc["comments"][number]) => ({
    author: c.author.name,
    body: c.body,
    createdAt: c.createdAt,
  });
  const waiting = new Set(threadsNeedingReply(doc.comments).map((c) => c.id));
  return {
    docId: doc.id,
    title: doc.title,
    version: doc.version,
    url: docUrl(doc.id),
    markdown: doc.markdown,
    threads: doc.comments
      .filter((c) => c.parentId === null)
      .map((root) => ({
        threadId: root.id,
        quote: root.quote,
        resolved: root.resolvedAt !== null,
        needsReply: waiting.has(root.id),
        comments: [root, ...doc.comments.filter((c) => c.parentId === root.id)].map(comment),
      })),
  };
}

function toolResult(result: object): PaseoToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(result) }],
    structuredContent: ensureValidJson(result),
  };
}
