import { describe, expect, it } from "vitest";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { ToolCallItem } from "@/types/stream";
import { isGroupableToolCall } from "./grouping";

function toolCall(name: string, detail: ToolCallDetail): ToolCallItem {
  return {
    kind: "tool_call",
    id: name,
    timestamp: new Date("2026-01-01T00:00:00.000Z"),
    payload: {
      source: "agent",
      data: { provider: "claude", callId: name, name, status: "completed", error: null, detail },
    },
  };
}

describe("isGroupableToolCall", () => {
  it("keeps a published doc out of tool-call runs, but not a doc call still running", () => {
    const output = { structuredContent: { docId: "AbCd1234", version: 1, url: null } };
    const input = { title: "Plan", markdown: "# Plan" };
    expect(
      isGroupableToolCall(toolCall("mcp__paseo__publish_doc", { type: "unknown", input, output })),
    ).toBe(false);
    expect(
      isGroupableToolCall(
        toolCall("mcp__paseo__publish_doc", { type: "unknown", input, output: null }),
      ),
    ).toBe(true);
  });
});
