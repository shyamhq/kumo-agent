import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const keychain = vi.hoisted(() => new Map<string, string>());

vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => keychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void keychain.set(key, value),
  deleteItemAsync: async (key: string) => void keychain.delete(key),
}));
vi.mock("expo-auth-session", () => ({}));

const { stopComputer, deleteAccount, KumoRefusedError, KumoSignedOutError } = await import("./api");

const answer = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("Kumo account", () => {
  beforeEach(() => keychain.set("kumo.session", "sess-1"));
  afterEach(() => {
    keychain.clear();
    vi.unstubAllGlobals();
  });

  it("stops by box ID using the phone session", async () => {
    const fetch = answer(200, { ok: true });
    vi.stubGlobal("fetch", fetch);
    await stopComputer("box-1");
    expect(fetch).toHaveBeenCalledWith("https://kumo.computer/boxes/box-1/stop", {
      method: "POST",
      headers: { authorization: "Bearer sess-1" },
    });
  });

  it("asks Kumo to delete the account, then forgets the session", async () => {
    const fetch = answer(200, { ok: true });
    vi.stubGlobal("fetch", fetch);

    await deleteAccount();

    expect(fetch).toHaveBeenCalledWith("https://kumo.computer/me", {
      method: "DELETE",
      headers: { authorization: "Bearer sess-1" },
    });
    expect(keychain.has("kumo.session")).toBe(false);
  });

  it("keeps the session when Kumo could not finish, so deleting again can", async () => {
    vi.stubGlobal("fetch", answer(500, { error: "internal" }));

    const failed = deleteAccount();

    // No sentence from Kumo: a plain error, which the app words itself.
    await expect(failed).rejects.toThrow("Kumo answered 500");
    await expect(failed).rejects.not.toBeInstanceOf(KumoRefusedError);
    expect(keychain.get("kumo.session")).toBe("sess-1");
  });

  it("says signed out when the session had already ended", async () => {
    vi.stubGlobal("fetch", answer(401, { error: "unauthorized" }));

    await expect(deleteAccount()).rejects.toBeInstanceOf(KumoSignedOutError);
    expect(keychain.has("kumo.session")).toBe(false);
  });
});
