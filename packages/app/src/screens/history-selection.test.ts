import { expect, it } from "vitest";
import { createHistorySelection } from "./history-selection";
import type { NavigateToAgentInput } from "@/utils/navigate-to-agent";

const first = { serverId: "host", id: "first", workspaceId: "project" };
const second = { ...first, id: "second" };

function setup(visible = true) {
  const opened: NavigateToAgentInput[] = [];
  let dismissals = 0;
  const selection = createHistorySelection((target) => opened.push(target), {
    isVisible: () => visible,
    dismiss() {
      dismissals++;
    },
  });
  return { selection, opened, dismissals: () => dismissals };
}

it("waits for keyboard dismissal and opens the first tapped History result only once", () => {
  const { selection, opened, dismissals } = setup();
  selection.select(first);
  selection.select(second);
  expect(opened).toEqual([]);
  expect(dismissals()).toBe(1);
  selection.keyboardDidHide();
  selection.keyboardDidHide();
  expect(opened).toEqual([
    { serverId: "host", agentId: "first", workspaceId: "project", pin: true },
  ]);
});

it("drops a selection when History closes or search regains focus during dismissal", () => {
  const { selection, opened } = setup();
  selection.select(first);
  selection.cancel();
  selection.keyboardDidHide();
  expect(opened).toEqual([]);
  selection.select(second);
  selection.keyboardDidHide();
  expect(opened.map((target) => target.agentId)).toEqual(["second"]);
});

it("opens immediately when the keyboard is hidden", () => {
  const { selection, opened, dismissals } = setup(false);
  selection.select(first);
  expect(dismissals()).toBe(0);
  expect(opened.map((target) => target.agentId)).toEqual(["first"]);
});
