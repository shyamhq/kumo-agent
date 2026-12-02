import { z } from "zod";
import {
  DocIdSchema,
  MAX_DOC_MARKDOWN_CHARS,
  PublishDocResultSchema,
  type PublishDocResult,
} from "@getpaseo/protocol/docs/types";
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
  resolveCallerAgent: () => { id: string; workspaceId?: string } | null;
}

export function registerDocTools({
  registerTool,
  paseoHome,
  resolveCallerAgent,
}: RegisterDocToolsOptions) {
  const docs = new DocStore(paseoHome);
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
      const caller = resolveCallerAgent();
      if (!caller) throw new PaseoToolInputError("publish_doc is only available to agents");
      const doc = await docs.publish({
        ...args,
        agentId: caller.id,
        workspaceId: caller.workspaceId ?? null,
      });
      const result: PublishDocResult = {
        docId: doc.id,
        version: doc.version,
        url: docUrl(doc.id),
      };
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: ensureValidJson(result),
      };
    },
  );
}
