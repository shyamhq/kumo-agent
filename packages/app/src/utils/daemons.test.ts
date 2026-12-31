import { expect, it } from "vitest";
import { showHostRecovery, resolveWakeScreen } from "./daemons";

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
  ["idle", false, false, true, "loading"],
  ["connecting", false, false, false, "loading"],
  ["connecting", true, false, false, "notice"],
  ["connecting", false, true, false, "notice"],
  ["connecting", false, true, true, "content"],
  ["offline", false, false, true, "notice"],
  ["error", false, false, false, "notice"],
  ["online", false, false, false, "content"],
] as const)(
  "selects the wake screen for %s (asleep=%s, slow=%s, recovery=%s)",
  (status, asleep, slow, recovery, expected) => {
    expect(resolveWakeScreen({ status, asleep, slow, recovery })).toBe(expected);
  },
);
