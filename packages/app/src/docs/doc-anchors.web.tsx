import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { View } from "react-native";
import type { DocAnchors, DocCompose, DocQuote } from "./doc-anchors";

const OPEN = "kumo-doc-comment";
const ACTIVE = "kumo-doc-comment-active";
/** The popover's width (doc-rail.tsx), so it opens inside the doc's right edge. */
const POPOVER_WIDTH = 320;

interface Painted {
  id: string;
  range: Range;
}

/** Paints the comment highlights: light yellow, deeper for the thread being read. Yellow on
 *  every theme, as a highlighter is. */
export function DocHighlightStyle() {
  return (
    <style>
      {`::highlight(${OPEN}) { background-color: rgb(250 204 21 / 0.3); }
::highlight(${ACTIVE}) { background-color: rgb(250 204 21 / 0.6); }`}
    </style>
  );
}

/**
 * Comments anchor to the exact text they quote. Each open thread's quote is found again in the
 * rendered text and highlighted with the CSS Custom Highlight API, which paints without touching
 * the DOM React owns. Selecting text in the doc opens a new comment under it; clicking a highlight
 * makes its thread the active one; a click elsewhere in the doc, or Escape, clears both.
 * ponytail: exact text, first match; a phrase that repeats highlights its first copy. Store a
 * prefix and suffix with the quote if that ever matters.
 */
export function useDocAnchors(
  containerRef: RefObject<View | null>,
  quotes: readonly DocQuote[],
): DocAnchors {
  const [compose, setCompose] = useState<DocCompose | null>(null);
  // The selection a new comment would quote stays marked while the box has focus.
  const [pending, setPending] = useState<Range | null>(null);
  const [order, setOrder] = useState<readonly string[]>([]);
  const [orphanIds, setOrphanIds] = useState<ReadonlySet<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const painted = useRef<Painted[]>([]);
  const activeRef = useRef(activeId);
  const repaint = useRef(() => {});

  useEffect(() => {
    const onPointerUp = (event: PointerEvent) => {
      const container = containerRef.current as unknown as HTMLElement | null;
      if (!container) return;
      const selection = window.getSelection();
      const range =
        selection && selection.rangeCount > 0 ? within(selection.getRangeAt(0), container) : null;
      // Range text joins text nodes the way the search below reads them (no added newlines).
      const quote = range ? range.toString().trim() : "";
      if (range && quote) {
        setCompose({ quote, ...below(container, range) });
        setPending(range);
        return;
      }
      // Clicks outside the doc (the popover, the rail) leave both as they are.
      if (!(event.target instanceof Node) || !container.contains(event.target)) return;
      const hit = painted.current.find((p) => contains(p.range, event.clientX, event.clientY));
      setCompose(null);
      setActiveId(hit ? hit.id : null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // A box that used the key (a mention list closing) has prevented it.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setCompose(null);
      setActiveId(null);
    };
    // Capture: the app's gesture handlers stop some pointer events before they bubble here.
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [containerRef]);

  useEffect(() => {
    const container = containerRef.current as unknown as HTMLElement | null;
    if (!container || typeof CSS === "undefined" || !("highlights" in CSS)) return;
    // One pair of highlights for the page: each mounted doc view (another tab, a split pane)
    // adds and removes only its own ranges.
    const open = sharedHighlight(OPEN);
    const active = sharedHighlight(ACTIVE);
    const unpaint = () => {
      for (const { range } of painted.current) {
        open.delete(range);
        active.delete(range);
      }
    };
    const paint = (found: Painted[]) => {
      unpaint();
      for (const p of found) (p.id === activeRef.current ? active : open).add(p.range);
      painted.current = found;
    };
    const anchor = () => {
      const nodes = textNodes(container);
      const text = nodes.map((n) => n.data).join("");
      const found: Painted[] = [];
      const orphans = new Set<string>();
      for (const { id, quote } of quotes) {
        const range = findText(nodes, text, quote);
        if (range) found.push({ id, range });
        else orphans.add(id);
      }
      found.sort((a, b) => a.range.compareBoundaryPoints(Range.START_TO_START, b.range));
      paint(found);
      const ids = found.map((p) => p.id);
      setOrder((previous) => (sameList(previous, ids) ? previous : ids));
      setOrphanIds((previous) => (sameSet(previous, orphans) ? previous : orphans));
    };
    repaint.current = () => paint(painted.current);
    anchor();
    // The renderer parses on a first async pass and re-renders on theme changes: anchor again.
    const observer = new MutationObserver(anchor);
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      unpaint();
      painted.current = [];
      repaint.current = () => {};
    };
  }, [containerRef, quotes]);

  useEffect(() => {
    activeRef.current = activeId;
    repaint.current();
  }, [activeId]);

  const marked = compose ? pending : null;
  useEffect(() => {
    if (!marked || typeof CSS === "undefined" || !("highlights" in CSS)) return;
    const highlight = sharedHighlight(OPEN);
    highlight.add(marked);
    return () => void highlight.delete(marked);
  }, [marked]);

  const closeCompose = useCallback(() => setCompose(null), []);
  const activate = useCallback((id: string | null) => {
    setActiveId(id);
    const quote = painted.current.find((p) => p.id === id)?.range.startContainer.parentElement;
    quote?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  return { compose, closeCompose, order, orphanIds, activeId, activate };
}

/**
 * The part of a selection inside the doc, or null when it has none. A drag or triple-click that
 * runs past the doc's last line (into the rail) still quotes the doc text it covered.
 */
function within(range: Range, container: HTMLElement): Range | null {
  if (!range.intersectsNode(container)) return null;
  const doc = document.createRange();
  doc.selectNodeContents(container);
  const part = range.cloneRange();
  if (part.compareBoundaryPoints(Range.START_TO_START, doc) < 0) {
    part.setStart(doc.startContainer, doc.startOffset);
  }
  if (part.compareBoundaryPoints(Range.END_TO_END, doc) > 0) {
    part.setEnd(doc.endContainer, doc.endOffset);
  }
  return part;
}

/** Just under `range`, kept inside the container's right edge. */
function below(container: HTMLElement, range: Range): { top: number; left: number } {
  const box = container.getBoundingClientRect();
  const rect = range.getBoundingClientRect();
  const left = Math.min(rect.left - box.left, box.width - POPOVER_WIDTH);
  return { top: rect.bottom - box.top + 8, left: Math.max(0, left) };
}

function contains(range: Range, x: number, y: number): boolean {
  return [...range.getClientRects()].some(
    (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
  );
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

function sharedHighlight(name: string): Highlight {
  const existing = CSS.highlights.get(name);
  if (existing) return existing;
  const highlight = new Highlight();
  // The active quote's colour wins where two quotes overlap.
  if (name === ACTIVE) highlight.priority = 1;
  CSS.highlights.set(name, highlight);
  return highlight;
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
