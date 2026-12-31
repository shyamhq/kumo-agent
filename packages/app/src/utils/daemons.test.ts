import { expect, it } from "vitest";
import { showHostRecovery, showWakeLoading } from "./daemons";

it.each(["idle", "connecting", "offline", "error"] as const)(
  "keeps mobile route actions available after wake stalls in %s",
  (status) => {
    expect(showHostRecovery({ status, isNative: true })).toBe(true);
    expect(showHostRecovery({ status, isNative: false })).toBe(
      status === "offline" || status === "error",
    );
  },
);

it.each([
  ["idle", false, false, true],
  ["connecting", false, false, true],
  ["connecting", true, false, false],
  ["connecting", false, true, false],
  ["offline", false, false, false],
  ["error", false, false, false],
] as const)(
  "shows neutral loading for %s (asleep=%s, slow=%s) only during initial connection",
  (status, asleep, slow, expected) => {
    expect(showWakeLoading({ status, asleep, slow })).toBe(expected);
  },
);
