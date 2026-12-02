import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MessageAuthor } from "@getpaseo/protocol/agent-types";
import type { Doc } from "@getpaseo/protocol/docs/types";
import { AgentNotFoundError } from "../../agent/agent-loading.js";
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

function connect(
  person: MessageAuthor | undefined,
  promptAgent: (doc: Doc, text: string) => Promise<void> = async () => {},
) {
  const sent: SessionOutboundMessage[] = [];
  const session = new DocsSession({
    emit: (m) => sent.push(m),
    paseoHome: home,
    person,
    promptAgent,
  });
  const call = async (msg: Parameters<DocsSession["dispatch"]>[0]) => {
    await session.dispatch(msg);
    const reply = sent.at(-1);
    if (reply?.type !== "docs.comment.response" && reply?.type !== "docs.get_doc.response") {
      throw new Error("no docs reply");
    }
    return reply.payload;
  };
  const sendToAgent = async (docId: string) => {
    await session.dispatch({ type: "docs.send_to_agent.request", requestId: "s", docId });
    const reply = sent.at(-1);
    if (reply?.type !== "docs.send_to_agent.response") throw new Error("no send reply");
    return reply.payload;
  };
  return { call, sendToAgent };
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
  // Everyone the gate named who has opened a doc, by their latest name: who `@` offers. The
  // off-gate owner is not one.
  expect(read.people).toEqual([{ id: "user_ana", name: "Ana" }]);
  const renamed = connect({ id: "user_ana", name: "Ana B" });
  const again = await renamed.call({ type: "docs.get_doc.request", requestId: "5", docId: doc.id });
  expect(again.people).toEqual([{ id: "user_ana", name: "Ana B" }]);
  // Off the gate the owner is offered everyone, and is not added.
  const owner = await connect(undefined).call({
    type: "docs.get_doc.request",
    requestId: "7",
    docId: doc.id,
  });
  expect(owner.people).toEqual([{ id: "user_ana", name: "Ana B" }]);

  // A people file it can't read starts the list again; docs still open.
  await writeFile(join(home, "docs", "people.json"), "{not json");
  const fresh = await ana.call({ type: "docs.get_doc.request", requestId: "6", docId: doc.id });
  expect(fresh).toMatchObject({ error: null, people: [{ id: "user_ana", name: "Ana" }] });
});

test("sends the doc's agent the threads waiting on it, and says when there are none or it is gone", async () => {
  const store = new DocStore(home);
  const doc = await store.publish({
    title: "Plan",
    markdown: "# Plan",
    agentId: "agent-1",
    workspaceId: null,
  });
  const prompts: { agentId: string; text: string }[] = [];
  const ana = connect({ id: "user_ana", name: "Ana" }, async (sent, text) => {
    prompts.push({ agentId: sent.agentId, text });
  });

  expect(await ana.sendToAgent(doc.id)).toMatchObject({
    agentId: null,
    error: "No comments are waiting for the agent",
  });

  await store.comment(
    doc.id,
    { kind: "add", body: "Why?", quote: null, parentId: null },
    { id: "user_ana", name: "Ana" },
  );
  expect(await ana.sendToAgent(doc.id)).toEqual({
    requestId: "s",
    agentId: "agent-1",
    error: null,
  });
  expect(prompts).toHaveLength(1);
  expect(prompts[0]?.text).toBe('Check the new comments on "Plan".');

  const gone = connect({ id: "user_ana", name: "Ana" }, async (sent) => {
    throw new AgentNotFoundError(sent.agentId);
  });
  expect((await gone.sendToAgent(doc.id)).error).toContain("was deleted");
});
