import { describe, expect, it } from "vitest";
import { threadsNeedingReply, type DocComment } from "./types.js";

function comment(
  id: string,
  parentId: string | null,
  authorId: string,
  resolved = false,
): DocComment {
  return {
    id,
    parentId,
    author: { id: authorId, name: authorId },
    body: id,
    quote: null,
    createdAt: "2026-12-02T00:00:00.000Z",
    resolvedAt: resolved ? "2026-12-02T01:00:00.000Z" : null,
  };
}

describe("threadsNeedingReply", () => {
  it("lists open threads whose last comment is a person's", () => {
    const comments = [
      comment("asked", null, "ana"),
      comment("answered", null, "ana"),
      comment("a1", "answered", "agent:x"),
      comment("again", null, "ana"),
      comment("a2", "again", "agent:x"),
      comment("a3", "again", "bo"),
      comment("done", null, "ana", true),
    ];
    expect(threadsNeedingReply(comments).map((c) => c.id)).toEqual(["asked", "again"]);
  });
});
