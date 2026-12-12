import { afterEach, describe, expect, it, vi } from "vitest";
import type { HostRuntimeConnectionStatus, HostRuntimeSnapshot } from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import { reloadWhenKumoGateRefuses } from "./gate";

/** One host whose status the test sets, and the listener the watcher subscribed. */
function oneHost(status: HostRuntimeConnectionStatus) {
  let listener = () => {};
  const store = {
    status,
    getHosts: () => [{ serverId: "s1" } as HostProfile],
    getSnapshot: () => ({ connectionStatus: store.status }) as HostRuntimeSnapshot,
    subscribeAll(next: () => void) {
      listener = next;
      return () => {};
    },
    notify: () => listener(),
  };
  return store;
}

const answer = (type: ResponseType) => vi.fn(async () => ({ type }) as Response);

describe("reloadWhenKumoGateRefuses", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reloads when the socket is down and the gate sends the page to sign-in", async () => {
    vi.stubGlobal("fetch", answer("opaqueredirect"));
    const store = oneHost("error");
    const reload = vi.fn();
    reloadWhenKumoGateRefuses(store, true, reload);

    store.notify();

    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it("leaves a page alone when the gate still lets it in: the computer is down", async () => {
    const fetch = answer("basic");
    vi.stubGlobal("fetch", fetch);
    const store = oneHost("offline");
    const reload = vi.fn();
    reloadWhenKumoGateRefuses(store, true, reload);

    store.notify();

    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect(reload).not.toHaveBeenCalled();
  });

  it("asks nothing while connected, or on a page no daemon served", () => {
    const fetch = answer("opaqueredirect");
    vi.stubGlobal("fetch", fetch);
    const online = oneHost("online");
    reloadWhenKumoGateRefuses(online, true, vi.fn());
    online.notify();
    const elsewhere = oneHost("error");
    reloadWhenKumoGateRefuses(elsewhere, false, vi.fn());
    elsewhere.notify();

    expect(fetch).not.toHaveBeenCalled();
  });
});
