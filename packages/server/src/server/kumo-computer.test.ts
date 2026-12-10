import { describe, expect, test, vi } from "vitest";
import { keepKumoComputerAwake, readKumoComputer } from "./kumo-computer.js";

describe("readKumoComputer", () => {
  test.each([
    [
      "https://6868--kumox-sg-rustic-jackal.staging.mykumo.xyz",
      { handle: "kumox-sg-rustic-jackal", host: "kumox-sg-rustic-jackal.staging.mykumo.xyz" },
    ],
    [
      "https://6868--deep-badger.mykumo.xyz/",
      { handle: "deep-badger", host: "deep-badger.mykumo.xyz" },
    ],
  ])("reads the computer from %s", (publicUrl, computer) => {
    expect(readKumoComputer(publicUrl)).toEqual(computer);
  });

  test.each([undefined, "", "http://6868--deep-badger.mykumo.xyz", "https://example.com"])(
    "is null off Kumo (%s)",
    (publicUrl) => {
      expect(readKumoComputer(publicUrl)).toBeNull();
    },
  );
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
