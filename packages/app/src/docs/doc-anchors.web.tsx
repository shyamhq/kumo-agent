import { useCallback, useEffect, useState, type RefObject } from "react";
import type { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { DocAnchors, DocQuote } from "./doc-anchors";

const HIGHLIGHT = "kumo-doc-comment";

/** Paints the comment highlight in the theme's colour, as chat Find does for its matches. */
export function DocHighlightStyle() {
  return (
    <style>{`::highlight(${HIGHLIGHT}) { background-color: ${styles.highlight.backgroundColor}; }`}</style>
  );
}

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
    // One highlight for the page: each mounted doc view (another tab, a split pane) adds and
    // removes only its own ranges.
    const highlight = sharedHighlight();
    let painted: Range[] = [];
    const anchor = () => {
      const nodes = textNodes(container);
      const text = nodes.map((n) => n.data).join("");
      const ranges: Range[] = [];
      const orphans = new Set<string>();
      for (const { id, quote } of quotes) {
        const range = findText(nodes, text, quote);
        if (range) ranges.push(range);
        else orphans.add(id);
      }
      for (const range of painted) highlight.delete(range);
      for (const range of ranges) highlight.add(range);
      painted = ranges;
      setOrphanIds((previous) => (sameSet(previous, orphans) ? previous : orphans));
    };
    anchor();
    // The renderer parses on a first async pass and re-renders on theme changes: anchor again.
    const observer = new MutationObserver(anchor);
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      for (const range of painted) highlight.delete(range);
    };
  }, [containerRef, quotes]);

  const clearSelection = useCallback(() => setSelection(null), []);
  return { selection, orphanIds, clearSelection };
}

function textNodes(container: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  return nodes;
}

/** A Range over the first occurrence of `text` in `all`, the joined data of `nodes`, or null. */
function findText(nodes: readonly Text[], all: string, text: string): Range | null {
  const start = all.indexOf(text);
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

function sharedHighlight(): Highlight {
  const existing = CSS.highlights.get(HIGHLIGHT);
  if (existing) return existing;
  const highlight = new Highlight();
  CSS.highlights.set(HIGHLIGHT, highlight);
  return highlight;
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}

const styles = StyleSheet.create((theme) => ({
  highlight: { backgroundColor: theme.colors.statusWarningTint },
}));
