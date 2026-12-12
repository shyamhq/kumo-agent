import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withKumo } from "./open.js";
import { DOC_INSTRUCTIONS } from "./docs.js";
import { THREAD_INSTRUCTIONS } from "./thread.js";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "kumo-open-"));
  await mkdir(join(home, ".kumo"));
  await writeFile(join(home, ".kumo", "computer.md"), "COMPUTER");
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function request(
  provider: string,
  overrides: Partial<PluginSessionOpenRequest> = {},
): PluginSessionOpenRequest {
  return {
    agentId: "agent-1",
    workspaceId: null,
    provider,
    cwd: "/work",
    reason: "create",
    purpose: "interactive",
    title: null,
    background: false,
    labels: {},
    metadata: {},
    tools: [],
    env: {},
    mcpServers: {},
    ...overrides,
  };
}

describe("withKumo", () => {
  it.each(["claude", "codex", "opencode"])("gives stock %s the instructions", async (provider) => {
    expect(await withKumo(request(provider), home)).toEqual(
      request(provider, {
        appendSystemPrompt: ["COMPUTER", THREAD_INSTRUCTIONS, DOC_INSTRUCTIONS],
      }),
    );
  });

  it.each(["pi", "claude-work"])("leaves %s alone", async (provider) => {
    expect(await withKumo(request(provider), home)).toBeUndefined();
  });

  it("keeps an earlier prompt", async () => {
    const opened = request("claude", { appendSystemPrompt: ["EARLIER"] });

    expect(await withKumo(opened, home)).toEqual(
      request("claude", {
        appendSystemPrompt: ["EARLIER", "COMPUTER", THREAD_INSTRUCTIONS, DOC_INSTRUCTIONS],
      }),
    );
  });
});
