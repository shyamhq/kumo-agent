import { useCallback, useEffect, useState, type RefObject } from "react";
import type { View } from "react-native";
import type { DocAnchors, DocQuote } from "./use-doc-anchors";

const HIGHLIGHT = "kumo-doc-comment";
// Amber at low alpha reads on light and dark themes alike. A ::highlight rule can't follow the theme
// through StyleSheet, so it is a constant.
const HIGHLIGHT_COLOR = "rgba(202, 138, 4, 0.28)";

/**
 * Comments anchor to the exact text they quote. A new selection inside the doc becomes the quote
 * to comment on; each open thread's quote is found again in the rendered text and highlighted with
 * the CSS Custom Highlight API, which paints without touching the DOM React owns.
 * ponytail: exact text, first match; a phrase that repeats highlights its first copy. Store a
 * prefix and suffix with the quote if that ever matters.
 */
export function useDocAnchors(
  containerRef: RefObject<View | null>,
  quotes: readonly DocQuote[],
): DocAnchors {
  const [selection, setSelection] = useState<string | null>(null);
  const [orphanIds, setOrphanIds] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const onChange = () => {
      const container = containerRef.current as unknown as HTMLElement | null;
      const range = window.getSelection()?.rangeCount ? window.getSelection()?.getRangeAt(0) : null;
      if (!container || !range || range.collapsed) return;
      if (!container.contains(range.commonAncestorContainer)) return;
      // Range text joins text nodes the way the search below reads them (no added newlines).
      const text = range.toString().trim();
      if (text) setSelection(text);
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, [containerRef]);

  useEffect(() => {
    const container = containerRef.current as unknown as HTMLElement | null;
    if (!container || typeof CSS === "undefined" || !("highlights" in CSS)) return;
    installHighlightStyle();
    const anchor = () => {
      const ranges: Range[] = [];
      const orphans = new Set<string>();
      for (const { id, quote } of quotes) {
        const range = findText(container, quote);
        if (range) ranges.push(range);
        else orphans.add(id);
      }
      CSS.highlights.set(HIGHLIGHT, new Highlight(...ranges));
      setOrphanIds((previous) => (sameSet(previous, orphans) ? previous : orphans));
    };
    anchor();
    // The renderer parses on a first async pass and re-renders on theme changes: anchor again.
    const observer = new MutationObserver(anchor);
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      CSS.highlights.delete(HIGHLIGHT);
    };
  }, [containerRef, quotes]);

  const clearSelection = useCallback(() => setSelection(null), []);
  return { selection, orphanIds, clearSelection };
}

/** A Range over the first occurrence of `text` in the container's text, or null. */
function findText(container: HTMLElement, text: string): Range | null {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  const start = nodes
    .map((n) => n.data)
    .join("")
    .indexOf(text);
  if (start < 0) return null;
  const range = document.createRange();
  let offset = 0;
  for (const node of nodes) {
    const end = offset + node.data.length;
    if (start >= offset && start < end) range.setStart(node, start - offset);
    if (start + text.length > offset && start + text.length <= end) {
      range.setEnd(node, start + text.length - offset);
      return range;
    }
    offset = end;
  }
  return null;
}

function installHighlightStyle() {
  const id = `${HIGHLIGHT}-style`;
  const style =
    document.getElementById(id) ?? document.head.appendChild(document.createElement("style"));
  style.id = id;
  style.textContent = `::highlight(${HIGHLIGHT}) { background-color: ${HIGHLIGHT_COLOR}; }`;
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}
