import React, { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Text, View } from "react-native";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DocAnchors, DocQuote } from "./doc-anchors";
import { useDocAnchors } from "./doc-anchors.web";

// App sources compile against the classic JSX runtime, which expects React on the global.
beforeEach(() => vi.stubGlobal("React", React));

const BOLD = { fontWeight: "bold" } as const;
let anchors: DocAnchors | null = null;
const recordAnchors = (next: DocAnchors) => {
  anchors = next;
};

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

function Harness({
  quotes,
  onAnchors,
}: {
  quotes: DocQuote[];
  onAnchors: (a: DocAnchors) => void;
}) {
  const ref = useRef<View>(null);
  onAnchors(useDocAnchors(ref, quotes));
  return (
    <View ref={ref} testID="doc">
      {/* The Markdown engine does not load in this harness (see question-form-card.browser.test);
          its web output is the same kind of nested DOM text, covered end to end by e2e. */}
      <Text>Plan</Text>
      <Text>
        Ship the <Text style={BOLD}>docs</Text> feature today.
      </Text>
    </View>
  );
}

async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i += 1) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
  expect(check()).toBe(true);
}

it("quotes a selection in the rendered doc, highlights open quotes, and marks missing ones", async () => {
  const quotes = [
    { id: "kept", quote: "feature today" },
    { id: "gone", quote: "a sentence a later version removed" },
  ];
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root?.render(<Harness quotes={quotes} onAnchors={recordAnchors} />));

  await until(() => anchors?.orphanIds.has("gone") === true && !anchors.orphanIds.has("kept"));
  expect(CSS.highlights.get("kumo-doc-comment")?.size).toBe(1);

  // Selecting rendered text becomes the quote to comment on.
  const bold = [...container.querySelectorAll("*")].find((el) => el.textContent === "docs");
  if (!bold) throw new Error("no 'docs' element");
  const range = document.createRange();
  range.selectNodeContents(bold);
  act(() => {
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await until(() => anchors?.selection === "docs");
});

const PLAN_QUOTES = [{ id: "a", quote: "Plan" }];
const TODAY_QUOTES = [{ id: "b", quote: "today" }];
const ignoreAnchors = () => {};

it("keeps each mounted doc view's highlights when another mounts or unmounts", async () => {
  const highlightSize = () => CSS.highlights.get("kumo-doc-comment")?.size ?? 0;
  const first = createRoot(document.body.appendChild(document.createElement("div")));
  root = first;
  act(() => first.render(<Harness quotes={PLAN_QUOTES} onAnchors={ignoreAnchors} />));
  await until(() => highlightSize() === 1);

  const second = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => second.render(<Harness quotes={TODAY_QUOTES} onAnchors={ignoreAnchors} />));
  await until(() => highlightSize() === 2);

  act(() => second.unmount());
  expect(highlightSize()).toBe(1);
});
