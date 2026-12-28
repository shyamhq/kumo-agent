// @vitest-environment jsdom
import { act, fireEvent, render, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import type { AgentScreenReadySyncState } from "@/hooks/use-agent-screen-state-machine";
import { kumoEndpoint } from "./plan";
import { KumoWake, useKumoChatSync } from "./wake.native";

const retry = vi.fn();
let status = "offline";
vi.mock("./api", () => ({ computersQuery: {} }));
vi.mock("@/data/query", () => ({
  useFetchQuery: () => ({ data: [{ handle: "atlas", status: "ready", asleep: true }] }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getSnapshot: () => ({ client: null }), retryConnection: retry }),
  useHostRuntimeConnectionStatus: () => status,
  useHosts: () => [
    {
      serverId: "s",
      connections: [{ type: "directTcp", endpoint: kumoEndpoint("atlas"), useTls: true }],
    },
  ],
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function chat(sync: AgentScreenReadySyncState) {
  return <Chat sync={sync} />;
}

function Chat({ sync }: { sync: AgentScreenReadySyncState }) {
  const { notice, submitDisabled } = useKumoChatSync("s", sync);
  return (
    <>
      {notice}
      <button type="button" disabled={submitDisabled}>
        Send
      </button>
    </>
  );
}

it("explains a cold start only for a Kumo host", () => {
  status = "offline";
  const view = render(<KumoWake serverId="s">Fallback</KumoWake>);
  expect(view.getByText(i18n.t("kumo.status.loadingChats"))).toBeDefined();
  view.rerender(<KumoWake serverId="other">Fallback</KumoWake>);
  expect(view.getByText("Fallback")).toBeDefined();
});

it("restores the route recovery actions when a cold connection stalls", () => {
  status = "offline";
  vi.useFakeTimers();
  const view = render(
    <KumoWake serverId="s" recovery>
      Manage host
    </KumoWake>,
  );
  act(() => vi.advanceTimersByTime(8000));
  expect(view.getByText("Manage host")).toBeDefined();
});

it("retries a sleeping computer and only allows sending after the chat catches up", () => {
  status = "offline";
  retry.mockClear();
  vi.useFakeTimers();
  const view = render(chat({ status: "reconnecting" }));
  const send = view.getByText("Send");
  expect(view.getByText("Waking up atlas…")).toBeDefined();
  expect(send.hasAttribute("disabled")).toBe(true);
  expect(retry).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(8000));
  fireEvent.click(view.getByText(i18n.t("common.actions.retry")));
  expect(retry).toHaveBeenCalledTimes(2);
  expect(retry).toHaveBeenCalledWith("s");
  status = "online";
  view.rerender(chat({ status: "catching_up", ui: "status" }));
  expect(view.getByText("Updating messages")).toBeDefined();
  expect(send.hasAttribute("disabled")).toBe(true);
  view.rerender(chat({ status: "sync_error", isRetrying: false }));
  expect(send.hasAttribute("disabled")).toBe(true);
  view.rerender(chat({ status: "idle" }));
  expect(send.hasAttribute("disabled")).toBe(false);
});

it("gives a new disconnect its own recovery delay while messages catch up", () => {
  vi.useFakeTimers();
  status = "offline";
  const view = render(chat({ status: "reconnecting" }));
  act(() => vi.advanceTimersByTime(8000));
  expect(view.getByText(i18n.t("kumo.slowWake"))).toBeDefined();
  status = "online";
  view.rerender(chat({ status: "catching_up", ui: "status" }));
  status = "offline";
  view.rerender(chat({ status: "reconnecting" }));
  act(() => vi.advanceTimersByTime(7999));
  expect(view.queryByText(i18n.t("kumo.slowWake"))).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(view.getByText(i18n.t("kumo.slowWake"))).toBeDefined();
});
