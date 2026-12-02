import type { MessageAuthor } from "@getpaseo/protocol/agent-types";
import { threadsNeedingReply, type Doc } from "@getpaseo/protocol/docs/types";

import { AgentNotFoundError } from "../../agent/agent-loading.js";
import { DocStore, docUrl } from "../../docs/store.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";

// Off Kumo's gate (the CLI, a local desktop) nobody is named, and the person there is the owner.
const LOCAL_AUTHOR: MessageAuthor = { id: "local", name: "Owner" };

export interface DocsSessionOptions {
  emit(message: SessionOutboundMessage): void;
  paseoHome: string;
  // Who Kumo's gate says this connection is; absent off the gate.
  person: MessageAuthor | undefined;
  // Sends the doc's agent a doc-comments message, as the chat's own send does.
  promptAgent(doc: Doc, text: string): Promise<void>;
}

export class DocsSession {
  private readonly docs: DocStore;

  constructor(private readonly options: DocsSessionOptions) {
    this.docs = new DocStore(options.paseoHome);
  }

  // Handles the docs.* requests; returns undefined for any other message.
  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "docs.get_doc.request":
        return this.answer("docs.get_doc.response", msg.requestId, () => this.docs.read(msg.docId));
      case "docs.comment.request":
        return this.answer("docs.comment.response", msg.requestId, () =>
          this.docs.comment(msg.docId, msg.op, this.author()),
        );
      case "docs.send_to_agent.request":
        return this.sendToAgent(msg.requestId, msg.docId);
      default:
        return undefined;
    }
  }

  // To the agent that last published the doc. A closed agent resumes and an archived one is
  // unarchived on the way; only a deleted agent fails.
  private async sendToAgent(requestId: string, docId: string): Promise<void> {
    const reply = (agentId: string | null, error: string | null) =>
      this.options.emit({
        type: "docs.send_to_agent.response",
        payload: { requestId, agentId, error },
      });
    try {
      const doc = await this.docs.read(docId);
      if (!doc) return reply(null, `No doc ${docId}`);
      if (threadsNeedingReply(doc.comments).length === 0) {
        return reply(null, "No comments are waiting for the agent");
      }
      // One plain line in the agent's chat; how to answer lives in the doc tools' descriptions.
      await this.options.promptAgent(doc, `Check the new comments on "${doc.title}".`);
      reply(doc.agentId, null);
    } catch (error) {
      if (error instanceof AgentNotFoundError) {
        return reply(
          null,
          `The agent that published this doc was deleted. Ask any agent to read docId ${docId}.`,
        );
      }
      reply(null, error instanceof Error ? error.message : String(error));
    }
  }

  private author(): MessageAuthor {
    return this.options.person ?? LOCAL_AUTHOR;
  }

  private async answer(
    type: "docs.get_doc.response" | "docs.comment.response",
    requestId: string,
    load: () => Promise<Doc | null>,
  ): Promise<void> {
    try {
      const doc = await load();
      const url = doc ? docUrl(doc.id) : null;
      // Only someone the gate names joins the list `@` offers; off the gate it is just the owner.
      const people = await this.docs.meet(this.options.person);
      this.options.emit({
        type,
        payload: { requestId, doc, url, viewerId: this.author().id, people, error: null },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.options.emit({
        type,
        payload: {
          requestId,
          doc: null,
          url: null,
          viewerId: this.author().id,
          people: [],
          error: message,
        },
      });
    }
  }
}
