import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MessageAuthor } from "@getpaseo/protocol/agent-types";
import { DocStore } from "../../docs/store.js";
import type { SessionOutboundMessage } from "../../messages.js";
import { DocsSession } from "./docs-session.js";

let home: string;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "docs-session-test-"));
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function connect(person: MessageAuthor | undefined) {
  const sent: SessionOutboundMessage[] = [];
  const session = new DocsSession({ emit: (m) => sent.push(m), paseoHome: home, person });
  const call = async (msg: Parameters<DocsSession["dispatch"]>[0]) => {
    await session.dispatch(msg);
    const reply = sent.at(-1);
    if (reply?.type !== "docs.comment.response" && reply?.type !== "docs.get_doc.response") {
      throw new Error("no docs reply");
    }
    return reply.payload;
  };
  return { call };
}

test("stamps the gate's person on a comment, falls back to Owner off the gate, and refuses another's delete", async () => {
  const doc = await new DocStore(home).publish({
    title: "Plan",
    markdown: "# Plan",
    agentId: "agent-1",
    workspaceId: null,
  });
  const ana = connect({ id: "user_ana", name: "Ana" });
  const local = connect(undefined);
  const add = { kind: "add", body: "Looks good", quote: null, parentId: null } as const;

  const afterAna = await ana.call({
    type: "docs.comment.request",
    requestId: "1",
    docId: doc.id,
    op: add,
  });
  expect(afterAna.doc?.comments[0]?.author).toEqual({ id: "user_ana", name: "Ana" });

  const afterLocal = await local.call({
    type: "docs.comment.request",
    requestId: "2",
    docId: doc.id,
    op: add,
  });
  expect(afterLocal.doc?.comments[1]?.author).toEqual({ id: "local", name: "Owner" });

  const commentId = afterAna.doc?.comments[0]?.id ?? "";
  const refused = await local.call({
    type: "docs.comment.request",
    requestId: "3",
    docId: doc.id,
    op: { kind: "delete", commentId },
  });
  expect(refused).toMatchObject({ doc: null, error: "Only its author can delete a comment" });

  const read = await ana.call({ type: "docs.get_doc.request", requestId: "4", docId: doc.id });
  expect(read.doc?.comments).toHaveLength(2);
  expect(read.viewerId).toBe("user_ana");
});
