import { describe, expect, it } from "vitest";
import type { DocComment } from "@getpaseo/protocol/docs/types";
import { railThreads } from "./doc-rail";

function comment(id: string, quote: string | null, extra: Partial<DocComment> = {}): DocComment {
  return {
    id,
    parentId: null,
    author: { id: "u", name: "U" },
    body: id,
    quote,
    createdAt: "2026-12-02T00:00:00.000Z",
    resolvedAt: null,
    ...extra,
  };
}

describe("railThreads", () => {
  it("puts whole-doc comments first, then quotes in doc order, then gone quotes; resolved apart", () => {
    const comments = [
      comment("late", "end of the doc"),
      comment("gone", "removed text"),
      comment("doc", null),
      comment("early", "start of the doc"),
      comment("reply", null, { parentId: "early" }),
      comment("done", "start", { resolvedAt: "2026-12-02T01:00:00.000Z" }),
    ];
    const { open, resolved } = railThreads(comments, ["early", "late"]);
    expect(open.map((c) => c.id)).toEqual(["doc", "early", "late", "gone"]);
    expect(resolved.map((c) => c.id)).toEqual(["done"]);
  });
});
