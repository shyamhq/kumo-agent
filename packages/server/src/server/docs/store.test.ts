import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { DocStore, applyCommentOp, docUrl } from "./store.js";

const ana = { id: "user_ana", name: "Ana" };
const bo = { id: "user_bo", name: "Bo" };
const publishInput = {
  title: "Plan",
  markdown: "# Plan\n\nShip it.",
  agentId: "agent-1",
  workspaceId: null,
};

describe("DocStore", () => {
  let home: string;
  let store: DocStore;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "doc-store-test-"));
    store = new DocStore(home);
  });

  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  test("publishes a doc to one file, and republishing keeps the id and bumps the version", async () => {
    const first = await store.publish(publishInput);
    expect(first.version).toBe(1);
    const onDisk = JSON.parse(await readFile(join(home, "docs", `${first.id}.json`), "utf8"));
    expect(onDisk.markdown).toBe("# Plan\n\nShip it.");

    await store.comment(
      first.id,
      { kind: "add", body: "Why now?", quote: "Ship it.", parentId: null },
      ana,
    );
    const second = await store.publish({ ...publishInput, docId: first.id, markdown: "# Plan v2" });
    expect(second).toMatchObject({ id: first.id, version: 2, markdown: "# Plan v2" });
    expect(second.comments).toHaveLength(1);
  });

  test("refuses an unknown doc and an id that would name another path", async () => {
    await expect(store.publish({ ...publishInput, docId: "AAAAAAAA" })).rejects.toThrow("No doc");
    await expect(store.read("../../x")).rejects.toThrow("Not a doc id");
    expect(await store.read("AAAAAAAA")).toBeNull();
  });

  test("concurrent comments all land", async () => {
    const doc = await store.publish(publishInput);
    await Promise.all(
      ["a", "b", "c", "d"].map((body) =>
        store.comment(doc.id, { kind: "add", body, quote: null, parentId: null }, ana),
      ),
    );
    expect((await store.read(doc.id))?.comments.map((c) => c.body).sort()).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });
});

describe("applyCommentOp", () => {
  const add = (body: string, parentId: string | null = null) =>
    ({ kind: "add", body, quote: null, parentId }) as const;

  test("replies are one level deep and only roots resolve", () => {
    const [root] = applyCommentOp([], add("root"), ana);
    const withReply = applyCommentOp([root], add("reply", root.id), bo);
    const reply = withReply[1];
    expect(() => applyCommentOp(withReply, add("deeper", reply.id), ana)).toThrow();
    expect(() =>
      applyCommentOp(withReply, { kind: "resolve", commentId: reply.id, resolved: true }, ana),
    ).toThrow();
    const resolved = applyCommentOp(
      withReply,
      { kind: "resolve", commentId: root.id, resolved: true },
      bo,
    );
    expect(resolved[0].resolvedAt).not.toBeNull();
  });

  test("only the author deletes, and deleting a root deletes its replies", () => {
    const [root] = applyCommentOp([], add("root"), ana);
    const thread = applyCommentOp([root], add("reply", root.id), bo);
    expect(() => applyCommentOp(thread, { kind: "delete", commentId: root.id }, bo)).toThrow();
    expect(applyCommentOp(thread, { kind: "delete", commentId: root.id }, ana)).toEqual([]);
  });
});

test("docUrl is the daemon's Kumo address, or null off Kumo", () => {
  expect(docUrl("AbCd1234", "https://6868--rustic-jackal.mykumo.xyz")).toBe(
    "https://6868--rustic-jackal.mykumo.xyz/docs/AbCd1234",
  );
  expect(docUrl("AbCd1234", undefined)).toBeNull();
  expect(docUrl("AbCd1234", "http://localhost:6767")).toBeNull();
});
