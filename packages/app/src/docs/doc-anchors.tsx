import type { RefObject } from "react";
import type { View } from "react-native";

export interface DocQuote {
  id: string;
  quote: string;
}

/** A new comment on the selected text, and where its popover opens: px from the doc's top left. */
export interface DocCompose {
  quote: string;
  top: number;
  left: number;
}

export interface DocAnchors {
  compose: DocCompose | null;
  closeCompose: () => void;
  /** Threads whose quote is in the doc, in the order the quotes appear. */
  order: readonly string[];
  /** Threads whose quote is no longer in the doc: they were made on an earlier version. */
  orphanIds: ReadonlySet<string>;
  /** The thread being read: its quote is marked deeper. Set by clicking its highlight. */
  activeId: string | null;
  /** Makes a thread the active one and scrolls the doc to its quote; null clears it. */
  activate: (id: string | null) => void;
}

const NONE: DocAnchors = {
  compose: null,
  closeCompose: () => {},
  order: [],
  orphanIds: new Set(),
  activeId: null,
  activate: () => {},
};

/** Native has no text-anchored comments yet (web: doc-anchors.web.tsx); threads show their quote. */
export function useDocAnchors(
  _containerRef: RefObject<View | null>,
  _quotes: readonly DocQuote[],
): DocAnchors {
  return NONE;
}

/** The highlights' colour rules; web only. */
export function DocHighlightStyle() {
  return null;
}
