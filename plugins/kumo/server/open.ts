import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { readKumoInstructions } from "./files.js";
import { DOC_INSTRUCTIONS } from "./docs.js";
import { THREAD_INSTRUCTIONS } from "./thread.js";

// The stock agents the worker writes Kumo's MCP servers for, so the instructions' `kumo-chrome`
// tools exist. Profiles that extend them have their own ids and are skipped.
const KUMO_MCP_PROVIDERS = new Set(["claude", "codex", "opencode"]);

/** The agent's open request with Kumo's instructions added, or undefined to leave it. */
export async function withKumo(
  request: PluginSessionOpenRequest,
  home: string,
): Promise<PluginSessionOpenRequest | undefined> {
  if (!KUMO_MCP_PROVIDERS.has(request.provider)) {
    return undefined;
  }
  const instructions = await readKumoInstructions(home);
  const prompt = request.appendSystemPrompt ?? [];
  const computer = instructions === null ? [] : [instructions];
  const appendSystemPrompt = [...prompt, ...computer, THREAD_INSTRUCTIONS, DOC_INSTRUCTIONS];
  return { ...request, appendSystemPrompt };
}
