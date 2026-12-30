import { mkdir, mkdtemp, rm, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";

import type { AgentPromptInput, AgentStreamEvent } from "../agent/agent-sdk-types.js";
import { parseAgentMessages } from "../agent/agent-messages/index.js";
import { DocStore } from "../docs/store.js";
import { createTestAgentClients } from "../test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import { DaemonClient } from "../test-utils/daemon-client.js";

/** What Kumo's gate sets for a signed-in person. */
const gate = (id: string, name: string) => ({ "x-kumo-user": id, "x-kumo-name": name });

async function sharedChatDaemon() {
  const artifacts = path.resolve(".artifacts");
  await mkdir(artifacts, { recursive: true });
  const root = await mkdtemp(path.join(artifacts, "shared-chat-"));
  const prompts: string[] = [];
  const clients: DaemonClient[] = [];
  const start = (history?: AgentStreamEvent[]) =>
    createTestPaseoDaemon({
      agentClients: createTestAgentClients({
        historyEvents: history,
        onStartTurn: (prompt: AgentPromptInput) => {
          const text = typeof prompt === "string" ? prompt : JSON.stringify(prompt);
          prompts.push(text);
        },
      }),
      paseoHomeRoot: path.join(root, "daemon"),
      staticDir: path.join(root, "static"),
      cleanup: false,
    });
  let daemon = await start();
  async function connect(headers: Record<string, string> = {}, clientId?: string) {
    const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws`, headers, clientId });
    clients.push(client);
    await client.connect();
    await client.fetchAgents({ subscribe: {} });
    return client;
  }
  /** Stops the daemon and starts another on the same home, as an update does. */
  async function restart(agentId: string, history: AgentStreamEvent[]) {
    await Promise.all(clients.splice(0).map((client) => client.close()));
    await daemon.close();
    const agents = path.join(root, "daemon", ".paseo", "agents");
    const files = await readdir(agents, { recursive: true });
    const file = path.join(agents, files.find((name) => name.endsWith(agentId + ".json"))!);
    const record = JSON.parse(await readFile(file, "utf8"));
    expect(record.thread).toBeUndefined();
    const thread = {
      writers: ["u_alice", "u_bob"],
      posts: ["old note", "already delivered"].map((text, index) => ({
        type: "user_message",
        text,
        clientMessageId: "post-" + index,
        author: { id: "u_bob", name: "Bob" },
      })),
    };
    await writeFile(file, JSON.stringify({ ...record, thread }));
    daemon = await start(history);
  }
  async function close() {
    await Promise.all(clients.map((client) => client.close()));
    await daemon.close();
    await rm(root, { recursive: true, force: true });
  }
  return { root, prompts, connect, restart, close };
}

test("a former shared chat sends ordinary prompts and files, keeping old posts in history only", async () => {
  const daemon = await sharedChatDaemon();
  try {
    const alice = await daemon.connect(gate("u_alice", "Alice"));
    const agent = await alice.createAgent({ provider: "claude", cwd: daemon.root });
    await alice.sendMessage(agent.id, "hello");
    await alice.waitForFinish(agent.id, 10_000);
    await daemon.restart(agent.id, [
      {
        type: "timeline",
        provider: "claude",
        item: {
          type: "user_message",
          text: '<paseo-system version="1" kind="person-post" author-id="u_bob" author-name="Bob" message-id="post-1">\nalready delivered\n</paseo-system>',
        },
      },
    ]);
    const owner = await daemon.connect(gate("u_alice", "Alice"));
    const timeline = await owner.fetchAgentTimeline(agent.id, { direction: "tail", limit: 50 });
    const posts = timeline.entries.flatMap(({ item }) =>
      item.type === "user_message" && item.author?.name === "Bob" ? [item.text] : [],
    );
    expect(posts).toEqual(["already delivered", "old note"]);
    await owner.sendMessage(agent.id, "fix it");
    await owner.waitForFinish(agent.id, 10_000);
    expect(daemon.prompts.at(-1)).toBe("fix it");
    await owner.sendMessage(agent.id, "look at this", {
      images: [{ data: "aGk=", mimeType: "image/png" }],
    });
    await owner.waitForFinish(agent.id, 10_000);
    expect(daemon.prompts.at(-1)).toContain("look at this");
  } finally {
    await daemon.close();
  }
});

test("a doc's Send to agent starts a turn with a document reference", async () => {
  const daemon = await sharedChatDaemon();
  try {
    const alice = await daemon.connect(gate("u_alice", "Alice"), "clid_shared_profile");
    const agent = await alice.createAgent({ provider: "claude", cwd: daemon.root });
    const docs = new DocStore(path.join(daemon.root, "daemon", ".paseo"));
    const doc = await docs.publish({
      title: "Plan",
      markdown: "# Plan",
      agentId: agent.id,
      workspaceId: null,
    });
    await docs.comment(
      doc.id,
      { kind: "add", body: "Why?", quote: null, parentId: null },
      { id: "u_alice", name: "Alice" },
    );
    // A browser profile keeps its client ID when another account signs in.
    expect((await alice.getDoc(doc.id)).viewerId).toBe("u_alice");
    const bob = await daemon.connect(gate("u_bob", "Bob"), "clid_shared_profile");
    expect((await bob.getDoc(doc.id)).viewerId).toBe("u_bob");
    const turns = daemon.prompts.length;

    expect(await bob.sendDocToAgent(doc.id)).toMatchObject({ agentId: agent.id, error: null });
    await bob.waitForFinish(agent.id, 10_000);
    expect(daemon.prompts).toHaveLength(turns + 1);
    const [sent] = parseAgentMessages(daemon.prompts.at(-1) ?? "") ?? [];
    expect(sent).toMatchObject({
      source: { kind: "doc-comments", docId: doc.id },
      text: 'Check the new comments on "Plan".',
    });
    // People see the one line, with no author; the doc it names stays in the envelope.
    const timeline = await bob.fetchAgentTimeline(agent.id, { direction: "tail", limit: 50 });
    const asked = timeline.entries.findLast((entry) => entry.item.type === "user_message")?.item;
    expect(asked).toMatchObject({ text: 'Check the new comments on "Plan".' });
    expect(asked).not.toHaveProperty("author");
  } finally {
    await daemon.close();
  }
});
