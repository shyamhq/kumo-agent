import { afterEach, describe, expect, it, vi } from "vitest";
import type { HostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { reloadWhenKumoGateRefuses } from "./gate";

/** One host with the given status, and the listener the watcher subscribed. */
function oneHost(connectionStatus: HostRuntimeConnectionStatus) {
  let listener = () => {};
  return {
    getHosts: () => [{ serverId: "s1" }],
    getSnapshot: () => ({ connectionStatus }),
    subscribeAll(next: () => void) {
      listener = next;
      return () => {};
    },
    notify: () => listener(),
  };
}

// An opaqueredirect Response cannot be constructed, so the fake answers with its type alone.
const answer = (type: ResponseType) => vi.fn(async () => ({ type }) as Response);

describe("reloadWhenKumoGateRefuses", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reloads when the socket is down and the gate sends the page to sign-in", async () => {
    vi.stubGlobal("fetch", answer("opaqueredirect"));
    const store = oneHost("error");
    const reload = vi.fn();
    reloadWhenKumoGateRefuses(store, reload);

    store.notify();

    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it("leaves a page alone when the gate still lets it in: the computer is down", async () => {
    const fetch = answer("basic");
    vi.stubGlobal("fetch", fetch);
    const store = oneHost("offline");
    const reload = vi.fn();
    reloadWhenKumoGateRefuses(store, reload);

    store.notify();

    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect(reload).not.toHaveBeenCalled();
  });

  it("asks nothing while connected", () => {
    const fetch = answer("opaqueredirect");
    vi.stubGlobal("fetch", fetch);
    const store = oneHost("online");
    reloadWhenKumoGateRefuses(store, vi.fn());

    store.notify();

    expect(fetch).not.toHaveBeenCalled();
  });
});
