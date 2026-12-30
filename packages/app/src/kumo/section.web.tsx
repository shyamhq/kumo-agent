import { useEffect } from "react";
import { getHostRuntimeStore, readInitialDaemonConnectionHint } from "@/runtime/host-runtime";
import { reloadWhenKumoGateRefuses } from "./gate";

/**
 * The web UI and the desktop app list no Kumo computers: Kumo is a phone-only host source. A page
 * a daemon served (it carries a connection hint) may sit behind Kumo's gate, so it watches for the
 * gate's hour running out.
 */
export function KumoSync() {
  useEffect(() => {
    if (readInitialDaemonConnectionHint() === null) return;
    return reloadWhenKumoGateRefuses(getHostRuntimeStore());
  }, []);
  return null;
}

export function KumoSection() {
  return null;
}

export function KumoSessionSettings() {
  return null;
}

export function KumoAccountSection() {
  return null;
}

export function ComputerHome({ children }: { children: React.ReactNode }) {
  return children;
}
export function ComputerPower() {
  return null;
}

export function useComputerStopping() {
  return false;
}
