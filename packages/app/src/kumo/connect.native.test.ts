import { expect, it, vi } from "vitest";

vi.mock("@/data/query-client", () => ({
  queryClient: {
    ensureQueryData: async () => [{ id: "c1", handle: "noble-heron", status: "ready" }],
  },
}));
vi.mock("./api", () => ({
  computersQuery: {},
  kumoFetch: async () =>
    // Another zone than the app's own: the origin must be the grant's, not one built here.
    new Response(
      JSON.stringify({ url: "https://code--noble-heron.staging.mykumo.xyz/?__kumo_grant=g1" }),
    ),
}));

const { kumoConnectOptions } = await import("./connect.native");
const { kumoEndpoint } = await import("./plan");

it("sends the gate its grant as a cookie, from the origin Kumo's grant names", async () => {
  const endpoint = kumoEndpoint("noble-heron");
  const { connectHeaders } = kumoConnectOptions({
    id: `direct:${endpoint}`,
    type: "directTcp",
    endpoint,
    useTls: true,
  });

  expect(await connectHeaders?.()).toEqual({
    Cookie: "__Host-kumo_grant=g1",
    origin: "https://code--noble-heron.staging.mykumo.xyz",
  });
});
