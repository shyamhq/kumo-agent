import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Kumo's instructions about this computer (its browsers and links), or null if there are none.
 * Read on every agent open, never cached: the Kumo worker rewrites the file.
 */
export async function readKumoInstructions(home: string): Promise<string | null> {
  try {
    const text = await readFile(join(home, ".kumo", "computer.md"), "utf8");
    return text.trim() || null;
  } catch (error) {
    // Missing off a Kumo computer, or before the worker writes it. Any other failure loses advice,
    // not access: it must not stop the agent from opening.
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      console.warn(`kumo: computer.md is unreadable (${String(error)})`);
    }
    return null;
  }
}
