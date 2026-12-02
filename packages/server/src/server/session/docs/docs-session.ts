import type { MessageAuthor } from "@getpaseo/protocol/agent-types";
import type { Doc } from "@getpaseo/protocol/docs/types";

import { DocStore, docUrl } from "../../docs/store.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";

// Off Kumo's gate (the CLI, a local desktop) nobody is named, and the person there is the owner.
const LOCAL_AUTHOR: MessageAuthor = { id: "local", name: "Owner" };

export interface DocsSessionOptions {
  emit(message: SessionOutboundMessage): void;
  paseoHome: string;
  // Who Kumo's gate says this connection is; absent off the gate.
  person: MessageAuthor | undefined;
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
      default:
        return undefined;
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
      this.options.emit({
        type,
        payload: { requestId, doc, url, viewerId: this.author().id, error: null },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.options.emit({
        type,
        payload: { requestId, doc: null, url: null, viewerId: this.author().id, error: message },
      });
    }
  }
}
