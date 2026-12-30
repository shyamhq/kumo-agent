import { z } from "zod";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import { kumo } from "./config";

export const computerSchema = z.object({
  id: z.string(),
  handle: z.string(),
  role: z.enum(["owner", "member"]).optional(),
  asleep: z.boolean().optional(),
  status: z.enum(["provisioning", "ready", "stopped", "failed"]),
});

export type Computer = z.infer<typeof computerSchema>;

/**
 * The server id a Kumo computer's host carries until its kumo-agent first answers; the host
 * runtime treats it as a placeholder and moves the host to the daemon's real id.
 */
export const KUMO_PLACEHOLDER_PREFIX = "kumo:";

export interface SyncPlan {
  /** Handles of computers to probe and add as hosts. */
  add: string[];
  /** Server ids of Kumo hosts to remove. */
  remove: string[];
}

/** Where a computer's kumo-agent is reached, through Kumo's gate. */
export function kumoEndpoint(handle: string): string {
  return `${kumo.label}--${handle}.${kumo.zone}:443`;
}

/**
 * The computer a host connection reaches, or null when it isn't one of Kumo's. TLS is part of the
 * rule: a Kumo connection carries a port grant, which must never go over plain ws://.
 */
export function kumoHandleOf(connection: HostConnection): string | null {
  if (connection.type !== "directTcp") return null;
  const prefix = `${kumo.label}--`;
  const suffix = `.${kumo.zone}:443`;
  const { endpoint } = connection;
  if (connection.useTls !== true || !endpoint.startsWith(prefix) || !endpoint.endsWith(suffix)) {
    return null;
  }
  const handle = endpoint.slice(prefix.length, -suffix.length);
  return /^[a-z0-9-]+$/.test(handle) ? handle : null;
}

/** The saved profile of each Kumo computer's host, by the computer's handle. */
export function kumoHostsByHandle(hosts: readonly HostProfile[]): Map<string, HostProfile> {
  const byHandle = new Map<string, HostProfile>();
  for (const host of hosts) {
    for (const connection of host.connections) {
      const handle = kumoHandleOf(connection);
      if (handle) byHandle.set(handle, host);
    }
  }
  return byHandle;
}

/**
 * Which computers become hosts and which Kumo hosts go. A ready computer gets one. A starting
 * computer keeps the one it has, so a restart doesn't drop its open workspace. A stopped, failed
 * or unlisted one loses it. Signed out, pass no computers. Other hosts are never touched.
 */
export function planSync(computers: readonly Computer[], hosts: readonly HostProfile[]): SyncPlan {
  const hostByHandle = kumoHostsByHandle(hosts);
  const statusByHandle = new Map(computers.map((computer) => [computer.handle, computer.status]));
  const add = computers
    .filter((computer) => computer.status === "ready" && !hostByHandle.has(computer.handle))
    .map((computer) => computer.handle);
  const remove = [...hostByHandle]
    .filter(([handle]) => {
      const status = statusByHandle.get(handle);
      return status !== "ready" && status !== "provisioning";
    })
    .map(([, host]) => host.serverId);
  return { add, remove };
}

interface ComputerOption {
  id: string;
  label: string;
  serverId?: string;
  computer?: Computer;
}

/** Account membership comes from /boxes even when no daemon has answered. */
export function computerOptions(
  computers: readonly Computer[],
  hosts: readonly HostProfile[],
): ComputerOption[] {
  const byHandle = kumoHostsByHandle(hosts);
  const options: ComputerOption[] = computers.map((computer) => {
    const host = computer.status === "ready" ? byHandle.get(computer.handle) : undefined;
    return {
      id: "box:" + computer.id,
      label: host?.label || computer.handle,
      computer,
      serverId: host?.serverId,
    };
  });
  for (const host of hosts) {
    if (!host.connections.some(kumoHandleOf)) {
      options.push({ id: "host:" + host.serverId, serverId: host.serverId, label: host.label });
    }
  }
  return options;
}

// The placeholder lets the runtime probe a booting box. It cannot own a workspace.
export function workspaceHostIds(hosts: readonly HostProfile[]): string[] {
  return hosts.map((h) => h.serverId).filter((id) => !id.startsWith(KUMO_PLACEHOLDER_PREFIX));
}
