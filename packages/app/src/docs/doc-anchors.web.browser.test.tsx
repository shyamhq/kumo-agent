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

function pointerUp(target: Element, x = 0, y = 0) {
  act(() => {
    target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: x, clientY: y }));
  });
}

it("highlights open quotes in doc order, marks missing ones, and follows the pointer", async () => {
  const quotes = [
    { id: "kept", quote: "feature today" },
    { id: "gone", quote: "a sentence a later version removed" },
    { id: "first", quote: "Plan" },
  ];
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root?.render(<Harness quotes={quotes} onAnchors={recordAnchors} />));

  await until(() => anchors?.orphanIds.has("gone") === true && !anchors.orphanIds.has("kept"));
  expect(anchors?.order).toEqual(["first", "kept"]);
  expect(CSS.highlights.get("kumo-doc-comment")?.size).toBe(2);

  // Selecting rendered text opens a new comment on it.
  const bold = [...container.querySelectorAll("*")].find((el) => el.textContent === "docs");
  if (!bold) throw new Error("no 'docs' element");
  const range = document.createRange();
  range.selectNodeContents(bold);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  pointerUp(bold);
  expect(anchors?.compose?.quote).toBe("docs");

  // Clicking a highlight makes its thread active and paints it deeper; plain text clears it.
  window.getSelection()?.removeAllRanges();
  const kept = [...(CSS.highlights.get("kumo-doc-comment") ?? [])].find(
    (r) => (r as Range).toString() === "feature today",
  ) as Range;
  const rect = kept.getBoundingClientRect();
  pointerUp(bold, rect.left + 2, rect.top + rect.height / 2);
  expect(anchors?.compose).toBeNull();
  expect(anchors?.activeId).toBe("kept");
  expect(CSS.highlights.get("kumo-doc-comment-active")?.size).toBe(1);
  pointerUp(bold, -100, -100);
  expect(anchors?.activeId).toBeNull();
  expect(CSS.highlights.get("kumo-doc-comment-active")?.size).toBe(0);

  // A card in the rail activates its thread the same way.
  act(() => anchors?.activate("first"));
  expect(anchors?.activeId).toBe("first");
  expect(CSS.highlights.get("kumo-doc-comment-active")?.size).toBe(1);
});

it("quotes only the doc part of a selection that runs past it, into the rail", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root?.render(<Harness quotes={[]} onAnchors={recordAnchors} />));
  await until(() => anchors !== null);
  const bold = [...container.querySelectorAll("*")].find((el) => el.textContent === "docs");
  if (!bold) throw new Error("no 'docs' element");
  const rail = document.body.appendChild(document.createElement("p"));
  rail.textContent = "Rail text";
  const range = document.createRange();
  range.setStart(bold.firstChild ?? bold, 0);
  range.setEnd(rail.firstChild ?? rail, 4);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  pointerUp(rail);
  expect(anchors?.compose?.quote).toBe("docs feature today.");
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
