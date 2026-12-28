import { describe, expect, it } from "vitest";
import { defaultHostAppearance } from "@/hosts/appearance";
import {
  defaultLifecycle,
  type DirectTcpHostConnection,
  type HostProfile,
} from "@/types/host-connection";
import {
  type Computer,
  computerSchema,
  workspaceHostIds,
  computerOptions,
  kumoEndpoint,
  kumoHandleOf,
  planSync,
} from "./plan";

function direct(endpoint: string, { useTls = true } = {}): DirectTcpHostConnection {
  return { id: `direct:${endpoint}`, type: "directTcp", endpoint, useTls };
}

function host(serverId: string, endpoint: string): HostProfile {
  return {
    serverId,
    label: serverId,
    appearance: defaultHostAppearance(),
    lifecycle: defaultLifecycle(),
    connections: [direct(endpoint)],
    preferredConnectionId: null,
    createdAt: "2026-11-25T00:00:00.000Z",
    updatedAt: "2026-11-25T00:00:00.000Z",
  };
}

function computer(handle: string, status: Computer["status"]): Computer {
  return { id: `id-${handle}`, handle, status };
}

describe("kumoHandleOf", () => {
  it("reads the computer from a TLS connection to a Kumo endpoint and nothing else", () => {
    expect(kumoHandleOf(direct(kumoEndpoint("noble-heron")))).toBe("noble-heron");
    expect(kumoHandleOf(direct("localhost:6767"))).toBeNull();
    expect(kumoHandleOf(direct("code--a.b.staging.mykumo.xyz:443"))).toBeNull();
    expect(kumoHandleOf(direct("code--noble-heron.example.co:443"))).toBeNull();
    expect(kumoHandleOf(direct("6868--noble-heron.mykumo.xyz:443"))).toBeNull();
  });

  // The grant rides on this answer: it must never go over plain ws://.
  it("refuses a Kumo endpoint without TLS", () => {
    expect(kumoHandleOf(direct(kumoEndpoint("noble-heron"), { useTls: false }))).toBeNull();
  });
});

describe("planSync", () => {
  const laptop = host("srv_laptop", "192.168.1.5:6767");
  const heron = host("srv_heron", kumoEndpoint("noble-heron"));
  const ibex = host("srv_ibex", kumoEndpoint("wild-ibex"));
  const lark = host("srv_lark", kumoEndpoint("swift-lark"));

  it("adds ready computers, keeps starting ones, and removes the rest", () => {
    const plan = planSync(
      [
        computer("noble-heron", "provisioning"),
        computer("wild-ibex", "stopped"),
        computer("calm-otter", "ready"),
        computer("bold-crane", "failed"),
      ],
      [laptop, heron, ibex, lark],
    );

    expect(plan).toEqual({ add: ["calm-otter"], remove: ["srv_ibex", "srv_lark"] });
  });

  it("removes every Kumo host when signed out, and only those", () => {
    expect(planSync([], [laptop, heron])).toEqual({ add: [], remove: ["srv_heron"] });
  });
});

describe("computerOptions", () => {
  const stopped = computer("atlas", "stopped");
  const ready = computer("swift", "ready");
  it("lists account computers before any agent connects", () => {
    expect(computerOptions([stopped, ready], [])).toMatchObject([
      { computer: stopped, serverId: undefined },
      { computer: ready, serverId: undefined },
    ]);
  });
  it("uses the trusted endpoint, excludes stale hosts and preserves manual hosts", () => {
    const hosts = [
      host("atlas", "localhost:6767"),
      host("old", kumoEndpoint("atlas")),
      host("gone", kumoEndpoint("other")),
      host("real", kumoEndpoint("swift")),
    ];
    expect(computerOptions([stopped, ready], hosts)).toMatchObject([
      { computer: stopped, serverId: undefined },
      { computer: ready, serverId: "real", label: "real" },
      { serverId: "atlas", label: "atlas" },
    ]);
  });
  it("keeps role and sleep status without guessing ownership", () => {
    expect(computerSchema.parse({ ...ready, role: "member", asleep: true })).toMatchObject({
      role: "member",
      asleep: true,
    });
    expect(computerSchema.parse(ready).role).toBeUndefined();
  });
});

it("lists a starting host without offering its temporary ID to workspace creation", () => {
  const starting = host("kumo:atlas", kumoEndpoint("atlas"));
  const laptop = host("local:1", "localhost:6767");
  expect(workspaceHostIds([starting])).toEqual([]);
  expect(workspaceHostIds([starting, laptop])).toEqual(["local:1"]);
  expect(workspaceHostIds([host("real", kumoEndpoint("atlas")), laptop])).toEqual([
    "real",
    "local:1",
  ]);
});
