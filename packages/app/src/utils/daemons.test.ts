import { expect, it } from "vitest";
import { showHostRecovery } from "./daemons";

it.each(["idle", "connecting", "offline", "error"] as const)(
  "keeps mobile route actions available after wake stalls in %s",
  (status) => {
    expect(showHostRecovery({ status, isNative: true })).toBe(true);
    expect(showHostRecovery({ status, isNative: false })).toBe(
      status === "offline" || status === "error",
    );
  },
);
