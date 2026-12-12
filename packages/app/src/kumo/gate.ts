import type { HostRuntimeConnectionStatus } from "@/runtime/host-runtime";

interface GateStore {
  getHosts(): readonly { serverId: string }[];
  getSnapshot(serverId: string): { connectionStatus: HostRuntimeConnectionStatus } | null;
  subscribeAll(listener: () => void): () => void;
}

const PROBE_INTERVAL_MS = 10_000;

/**
 * A page a Kumo computer serves reaches its daemon through Kumo's gate, whose cookie lasts a
 * preview grant's hour. Past it the gate refuses a new socket, so the first reconnect after the
 * hour looks like the computer being down. A same-origin request tells the two apart: the gate
 * answers it with a redirect to Kumo's sign-in. A reload follows that redirect, which signs the
 * page back in with no prompt.
 */
export function reloadWhenKumoGateRefuses(
  store: GateStore,
  reload: () => void = () => window.location.reload(),
): () => void {
  let lastProbe = 0;
  const probe = async () => {
    const down = store.getHosts().some((host) => {
      const status = store.getSnapshot(host.serverId)?.connectionStatus;
      return status === "offline" || status === "error";
    });
    if (!down || Date.now() - lastProbe < PROBE_INTERVAL_MS) return;
    lastProbe = Date.now();
    try {
      const response = await fetch("/", { method: "HEAD", redirect: "manual", cache: "no-store" });
      if (response.type === "opaqueredirect") reload();
    } catch {
      // The computer itself is down: the runtime keeps reconnecting.
    }
  };
  return store.subscribeAll(() => void probe());
}
