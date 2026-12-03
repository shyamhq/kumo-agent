import { readPublishedDoc } from "@getpaseo/protocol/paseo-tool-presentation/index";
import { describeToolCall } from "@/tool-calls/detail-level/describe";
import type { StreamItem } from "@/types/stream";

/**
 * What a row hands the person, as opposed to a step of the agent's work. Tool-call runs never
 * swallow one, and a folded turn keeps one in sight. Derived from rows the providers already
 * normalise: a doc, speech and plan are tool calls; an image a tool returned is an assistant
 * message holding only that image (server `provider-image-output.ts`), from every provider.
 */
export type Deliverable =
  | { kind: "doc"; docId: string }
  | { kind: "speech" }
  | { kind: "plan" }
  | { kind: "image" };

// `![alt](source)` with `]`, `)` and `\` escaped, as the server writes a provider's image.
const IMAGE = String.raw`!\[(?:\\.|[^\]\\])*\]\((?:\\.|[^)\\])*\)`;
const IMAGES_ONLY = new RegExp(String.raw`^\s*(?:${IMAGE}\s*)+$`);

/** What this row hands the person; null for a working step. */
export function readDeliverable(item: StreamItem): Deliverable | null {
  if (item.kind === "assistant_message") {
    return IMAGES_ONLY.test(item.text) ? { kind: "image" } : null;
  }
  if (item.kind !== "tool_call") return null;
  const { name, detail } = describeToolCall(item);
  if (detail.type === "plan") return { kind: "plan" };
  if (name.trim().toLowerCase() === "speak") return { kind: "speech" };
  const doc = readPublishedDoc(name, detail);
  return doc ? { kind: "doc", docId: doc.docId } : null;
}

/**
 * Of a folded turn's rows, the deliverables that stay in sight: each doc's latest publish, and
 * the latest image, speech and plan. Earlier ones are one tap away, in the opened turn; a turn
 * with several images shows them all as thumbnails instead (`collapseTurns`).
 */
export function keptDeliverableIds(items: readonly StreamItem[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const kept = new Set<string>();
  for (const item of items.toReversed()) {
    const deliverable = readDeliverable(item);
    if (!deliverable) continue;
    const key = deliverable.kind === "doc" ? `doc:${deliverable.docId}` : deliverable.kind;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.add(item.id);
  }
  return kept;
}
