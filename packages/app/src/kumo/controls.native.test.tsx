// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRef, type ReactNode } from "react";
import type { View } from "react-native";
import { Combobox, type ComboboxProps, type ComboboxItemProps } from "@/components/ui/combobox";
import { queryClient } from "@/data/query-client";
import { computerSchema, kumoEndpoint } from "./plan";
import { ComputerPicker } from "./picker.native";
import { ComputerPower, useComputerStopping } from "./section.native";
import { i18n } from "@/i18n/i18next";

const { start, stop, confirm, back } = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  confirm: vi.fn(),
  back: vi.fn(),
}));
const box = computerSchema.parse({ id: "box-7", handle: "atlas", role: "owner", status: "ready" });
const hosts = [
  {
    serverId: "daemon",
    label: "Studio",
    connections: [{ type: "directTcp", useTls: true, endpoint: kumoEndpoint("atlas") }],
  },
];
vi.mock("./api", () => ({
  signedInQuery: { queryKey: ["signed"], queryFn: async () => true, staleTimeMs: 30000 },
  computersQuery: { queryKey: ["boxes"], queryFn: async () => [box], staleTimeMs: 30000 },
  failureSentence: (error: Error | null) => (error ? i18n.t("kumo.errors.generic") : undefined),
  startComputer: start,
  stopComputer: stop,
}));
vi.mock("./wake", () => ({
  useKumoHost: () => ({ computer: queryClient.getQueryData<(typeof box)[]>(["boxes"])?.[0] }),
}));
vi.mock("@/components/icons/kumo-logo", () => ({}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirm }));
vi.mock("@/utils/open-external-url", () => ({}));
vi.mock("expo-router", () => ({ useRouter: () => ({ canGoBack: () => true, back }) }));
vi.mock("expo-router/react-navigation", () => ({
  useNavigation: () => ({ isFocused: () => true }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [{ ...hosts[0], serverId: "kumo:atlas" }],
  useHostRuntimeConnectionStatuses: () => new Map([["kumo:atlas", "online"]]),
  getHostRuntimeStore: () => ({ getHosts: () => hosts }),
}));
vi.mock("@/components/hosts/host-picker", () => ({}));
vi.mock("@/components/settings/headings/settings-section", () => ({}));
vi.mock("@/components/settings", () => ({
  SettingsCard: ({ children }: { children: ReactNode }) => children,
  SettingsRow: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    loading,
  }: {
    children: ReactNode;
    onPress: () => void;
    loading: boolean;
  }) => (
    <button type="button" disabled={loading} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/combobox", () => ({
  Combobox: vi.fn(({ options, renderOption }: ComboboxProps) =>
    options.map((option) => (
      <div key={option.id}>
        {renderOption?.({ option, selected: false, active: false, onPress: vi.fn() })}
      </div>
    )),
  ),
  ComboboxItem: ({ label, description, trailingAction }: ComboboxItemProps) => (
    <div>
      {label}
      <span>{description}</span>
      {trailingAction}
    </div>
  ),
}));
beforeEach(() => {
  queryClient.setQueryData(["signed"], true);
  queryClient.setQueryData(["boxes"], [box]);
});
afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.clearAllMocks();
});
function picker(status: "stopped" | "ready" = "stopped") {
  queryClient.setQueryData(["boxes"], [{ ...box, status }]);
  const select = vi.fn();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ComputerPicker
        hosts={[]}
        value=""
        onSelect={select}
        anchorRef={createRef<View>()}
        open
        onOpenChange={vi.fn()}
      >
        {null}
      </ComputerPicker>
    </QueryClientProvider>,
  );
  return { view, select };
}
it("never selects a temporary host even when it reports online", () => {
  const { select } = picker("ready");
  const props = vi.mocked(Combobox).mock.lastCall![0];
  props.onSelect(props.options[0]!.id);
  expect(select).not.toHaveBeenCalled();
});

it("starts a stopped computer without selecting it as a workspace host", async () => {
  const { view, select } = picker();
  const button = view.getByText(i18n.t("kumo.start"));
  for (let i = 0; i < 100; i++) fireEvent.click(button);
  await waitFor(() => expect(start).toHaveBeenCalledWith("box-7"));
  expect(start).toHaveBeenCalledTimes(1);
  expect(select).not.toHaveBeenCalled();
});
it("trusts a confirmed start even when the action response times out", async () => {
  start.mockRejectedValueOnce(new Error("timeout"));
  const { view } = picker();
  fireEvent.click(view.getByText(i18n.t("kumo.start")));
  await waitFor(() =>
    expect(view.getByText(i18n.t("agentPanel.states.reconnecting"))).toBeTruthy(),
  );
  expect(view.queryByText(i18n.t("kumo.errors.generic"))).toBeNull();
});

function Connection() {
  return useComputerStopping("daemon") ? "Stopping" : "Online";
}

function power() {
  return render(
    <QueryClientProvider client={queryClient}>
      <Connection />
      <ComputerPower serverId="daemon" />
    </QueryClientProvider>,
  );
}

it("only stops after confirmation and leaves the host page", async () => {
  const pending = Promise.withResolvers<void>();
  stop.mockReturnValueOnce(pending.promise);
  const view = power();
  confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValueOnce(true);
  const button = view.getByText(i18n.t("kumo.stop"));
  fireEvent.click(button);
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  expect(stop).not.toHaveBeenCalled();
  fireEvent.click(button);
  fireEvent.click(button);
  await view.findByText("Stopping");
  pending.resolve();
  expect(stop).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  expect(stop.mock.calls[0]?.[0]).toBe("box-7");
});
it.each(["member", undefined])("hides Stop for access %s", (role) => {
  queryClient.setQueryData(["boxes"], [{ ...box, role }]);
  const view = power();
  expect(view.queryByText(i18n.t("kumo.stop"))).toBeNull();
});

it("rechecks access if the computer is shared while confirmation is open", async () => {
  const view = power();
  confirm.mockImplementationOnce(async () => {
    queryClient.setQueryData(["boxes"], [{ ...box, role: "member" }]);
    return true;
  });
  fireEvent.click(view.getByText(i18n.t("kumo.stop")));
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  expect(stop).not.toHaveBeenCalled();
});
