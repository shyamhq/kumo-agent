import { describe, expect, test, vi } from "vitest";
import { keepKumoComputerAwake, readKumoHandle } from "./kumo-computer.js";

describe("readKumoHandle", () => {
  test.each([
    ["https://code--kumox-sg-rustic-jackal.staging.mykumo.xyz", "kumox-sg-rustic-jackal"],
    ["https://code--deep-badger.mykumo.xyz/", "deep-badger"],
  ])("reads the handle from %s", (publicUrl, handle) => {
    expect(readKumoHandle(publicUrl)).toBe(handle);
  });

  test.each([
    undefined,
    "",
    "http://code--deep-badger.mykumo.xyz",
    "https://6868--deep-badger.mykumo.xyz",
    "https://example.com",
  ])("is null off Kumo (%s)", (publicUrl) => {
    expect(readKumoHandle(publicUrl)).toBeNull();
  });
});

describe("keepKumoComputerAwake", () => {
  test("pings the computer's own Agent37 address only while busy", () => {
    vi.useFakeTimers();
    const pinged: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => pinged.push(url));
    let busy = true;
    const stop = keepKumoComputerAwake(() => busy, "ab12cd34ef");

    vi.advanceTimersByTime(2 * 60_000);
    busy = false;
    vi.advanceTimersByTime(2 * 60_000);
    busy = true;
    stop();
    vi.advanceTimersByTime(2 * 60_000);

    expect(pinged).toEqual(["https://kw-ab12cd34ef.agent37.app/"]);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
