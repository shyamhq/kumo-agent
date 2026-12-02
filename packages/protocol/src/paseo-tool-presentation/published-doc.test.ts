import { describe, expect, it } from "vitest";
import { readPublishedDoc } from "./index.js";

const input = { title: "Rollout plan", markdown: "# Plan" };
const result = { docId: "AbCd1234", version: 2, url: "https://6868--a.mykumo.xyz/docs/AbCd1234" };

describe("readPublishedDoc", () => {
  it("reads a finished call in each provider's shape", () => {
    const expected = { docId: "AbCd1234", title: "Rollout plan", version: 2, url: result.url };
    // Claude: its provider's `{ output }` wrapper, as a real Claude agent's call stored it on a
    // Kumo computer (kumo.10).
    expect(
      readPublishedDoc("mcp__paseo__publish_doc", {
        type: "unknown",
        input,
        output: { output: result },
      }),
    ).toEqual(expected);
    // An MCP result with structured content.
    expect(
      readPublishedDoc("mcp__paseo__publish_doc", {
        type: "unknown",
        input,
        output: { structuredContent: result },
      }),
    ).toEqual(expected);
    // Codex: dotted name, the result as a JSON text block.
    expect(
      readPublishedDoc("paseo.publish_doc", {
        type: "unknown",
        input,
        output: { content: [{ type: "text", text: JSON.stringify(result) }] },
      }),
    ).toEqual(expected);
    // OpenCode's native bridge: plain output.
    expect(
      readPublishedDoc("paseo_publish_doc", { type: "unknown", input, output: result }),
    ).toEqual(expected);
    // OMP's native host tools: the bare name.
    expect(readPublishedDoc("publish_doc", { type: "unknown", input, output: result })).toEqual(
      expected,
    );
  });

  it("is null for a running call or another tool", () => {
    expect(
      readPublishedDoc("mcp__paseo__publish_doc", { type: "unknown", input, output: null }),
    ).toBeNull();
    expect(
      readPublishedDoc("mcp__paseo__list_agents", { type: "unknown", input, output: result }),
    ).toBeNull();
  });
});
