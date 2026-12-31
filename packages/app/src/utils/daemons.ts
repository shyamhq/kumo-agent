import type { HostRuntimeConnectionStatus } from "@/runtime/host-runtime";
import { assertUnreachable } from "./exhaustive";

export function formatConnectionStatus(status: HostRuntimeConnectionStatus): string {
  switch (status) {
    case "online":
      return "Online";
    case "connecting":
      return "Connecting";
    case "offline":
      return "Offline";
    case "error":
      return "Error";
    case "idle":
      return "Idle";
    default:
      return assertUnreachable(status);
  }
}

export type ConnectionStatusTone = "success" | "warning" | "error" | "muted";

export function getConnectionStatusTone(status: HostRuntimeConnectionStatus): ConnectionStatusTone {
  switch (status) {
    case "online":
      return "success";
    case "connecting":
      return "warning";
    case "error":
      return "error";
    case "offline":
      return "warning";
    case "idle":
      return "muted";
    default:
      return assertUnreachable(status);
  }
}

interface HostRecovery {
  status: Exclude<HostRuntimeConnectionStatus, "online">;
  isNative: boolean;
}

// KumoWake already waits before revealing the route. A stalled probe can still be connecting.
export function showHostRecovery({ status, isNative }: HostRecovery): boolean {
  return isNative || status === "offline" || status === "error";
}

// Let the saved conversation load from disk before showing connection trouble.
export function resolveWakeScreen({
  status,
  asleep,
  slow,
  recovery,
}: {
  status: HostRuntimeConnectionStatus;
  asleep: boolean;
  slow: boolean;
  recovery?: boolean;
}): "content" | "loading" | "notice" {
  if (status === "online" || (slow && recovery)) return "content";
  if (!asleep && !slow && (status === "idle" || status === "connecting")) return "loading";
  return "notice";
}
