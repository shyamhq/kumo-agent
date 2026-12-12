import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";

interface GateStore {
  getHosts(): HostProfile[];
  getSnapshot(serverId: string): HostRuntimeSnapshot | null;
  subscribeAll(listener: () => void): () => void;
}

const PROBE_INTERVAL_MS = 10_000;

/**
 * A page a Kumo computer serves reaches its daemon through Kumo's gate, whose cookie lasts a
 * preview grant's hour. Past it the gate refuses the socket, which looks like the computer being
 * down. A same-origin request tells the two apart: the gate answers it with a redirect to Kumo's
 * sign-in. A reload follows that redirect, which signs the page back in with no prompt.
 *
 * Only for a page a daemon served (`servedByDaemon`); anywhere else nothing redirects.
 */
export function reloadWhenKumoGateRefuses(
  store: GateStore,
  servedByDaemon: boolean,
  reload: () => void = () => window.location.reload(),
): () => void {
  if (!servedByDaemon) return () => {};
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
