import type { RefObject } from "react";
import type { View } from "react-native";

export interface DocQuote {
  id: string;
  quote: string;
}

export interface DocAnchors {
  /** The text a new comment would quote; null when nothing in the doc is selected. */
  selection: string | null;
  /** Threads whose quote is no longer in the doc: they were made on an earlier version. */
  orphanIds: ReadonlySet<string>;
  clearSelection: () => void;
}

const NONE: DocAnchors = { selection: null, orphanIds: new Set(), clearSelection: () => {} };

/** Native has no text-anchored comments yet (web: doc-anchors.web.tsx); threads show their quote. */
export function useDocAnchors(
  _containerRef: RefObject<View | null>,
  _quotes: readonly DocQuote[],
): DocAnchors {
  return NONE;
}

/** The highlight's colour rule; web only. */
export function DocHighlightStyle() {
  return null;
}
