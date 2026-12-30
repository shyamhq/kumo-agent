import type { TFunction } from "i18next";
import { AuthRequest, exchangeCodeAsync, fetchDiscoveryAsync } from "expo-auth-session";
import * as SecureStore from "expo-secure-store";
import { z } from "zod";
import { queryClient } from "@/data/query-client";
import { kumo } from "./config";
import { type Computer, computerSchema } from "./plan";

// The Kumo session can mint a worker token for every computer its holder reaches, so it lives in
// the Keychain, not AsyncStorage.
const TOKEN_KEY = "kumo.session";

export const signedInQuery = {
  queryKey: ["kumo", "signed-in"],
  networkMode: "always" as const,
  queryFn: async () => (await SecureStore.getItemAsync(TOKEN_KEY)) !== null,
  dataShape: "value" as const,
  staleTimeMs: 60_000,
};

const exchangeSchema = z.object({ token: z.string() });
const refusalSchema = z.object({ message: z.string() });

/** Kumo answered, and said no. `message` is the sentence Kumo wrote for the person. */
export class KumoRefusedError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class KumoSignedOutError extends Error {
  constructor() {
    super("Signed out of Kumo");
  }
}

// Signed out switches to sign-in. Only Kumo refusals carry user-facing messages.
export function failureSentence(error: Error | null, t: TFunction): string | undefined {
  if (!error || error instanceof KumoSignedOutError) return;
  return error instanceof KumoRefusedError ? error.message : t("kumo.errors.generic");
}

/** Kumo's own sentence when it wrote one; otherwise a plain error, which the app words itself. */
async function refusal(response: Response): Promise<Error> {
  const parsed = refusalSchema.safeParse(await response.json().catch(() => null));
  return parsed.success
    ? new KumoRefusedError(response.status, parsed.data.message)
    : new Error(`Kumo answered ${response.status}`);
}

/** Ends the session here. The person's computer list goes with it: nothing may read it after. */
async function forgetSession(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  queryClient.removeQueries({ queryKey: computersQuery.queryKey });
  await queryClient.invalidateQueries({ queryKey: signedInQuery.queryKey });
}

/**
 * Clerk runs the sign-in in the system's browser sheet (PKCE, every Clerk method, the consent
 * screen), and Kumo trades the app's OAuth token for its own session. The sheet is ephemeral, so
 * it never finishes as whoever Safari happens to remember. A dismissed sheet is not an error.
 */
export async function signIn(): Promise<void> {
  const discovery = await fetchDiscoveryAsync(kumo.issuer);
  const request = new AuthRequest({
    clientId: kumo.clientId,
    redirectUri: kumo.redirectUri,
    scopes: ["openid", "email", "profile"],
  });
  const result = await request.promptAsync(discovery, { preferEphemeralSession: true });
  if (result.type === "error") throw result.error ?? new Error("Sign-in failed");
  if (result.type !== "success") return;
  // `AuthRequest` makes one for every prompt (`usePKCE` is on by default).
  const verifier = request.codeVerifier;
  if (!verifier) throw new Error("Sign-in started without a PKCE verifier");

  const tokens = await exchangeCodeAsync(
    {
      clientId: kumo.clientId,
      code: result.params.code,
      redirectUri: kumo.redirectUri,
      extraParams: { code_verifier: verifier },
    },
    discovery,
  );
  const response = await fetch(`${kumo.api}/auth/phone/exchange`, {
    method: "POST",
    headers: { authorization: `Bearer ${tokens.accessToken}` },
  });
  if (!response.ok) throw await refusal(response);
  const { token } = exchangeSchema.parse(await response.json());
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await queryClient.invalidateQueries({ queryKey: ["kumo"] });
}

/**
 * Ends this phone's Kumo session: here at once, then on Kumo when it answers. A Kumo that can't be
 * reached lets the session lapse on its own within a week.
 */
export async function signOut(): Promise<void> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  await forgetSession();
  if (!token) return;
  void fetch(`${kumo.api}/auth/logout`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

/**
 * Deletes the person's Kumo account, their computers and everything Kumo holds for them, then
 * forgets the session Kumo already ended. A failure keeps it, so deleting again finishes the job.
 */
export async function deleteAccount(): Promise<void> {
  await kumoFetch("/me", { method: "DELETE" });
  await forgetSession();
}

/** A control-plane call as the signed-in person. A 401 means the session is over: sign in again. */
export async function kumoFetch(
  path: string,
  { method = "GET" }: { method?: "GET" | "POST" | "DELETE" } = {},
): Promise<Response> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!token) throw new KumoSignedOutError();
  const response = await fetch(`${kumo.api}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
  });
  if (response.status === 401) {
    await forgetSession();
    throw new KumoSignedOutError();
  }
  if (!response.ok) throw await refusal(response);
  return response;
}

const listSchema = z.object({ boxes: z.array(computerSchema) });

/** Every computer the signed-in person owns or was given. */
export const computersQuery = {
  queryKey: ["kumo", "computers"],
  queryFn: async (): Promise<Computer[]> =>
    listSchema.parse(await (await kumoFetch("/boxes")).json()).boxes,
  // A value, not a list: a list keeps its previous data while refetching, and the only previous
  // data this query can have is the last session's computers.
  dataShape: "value" as const,
  staleTimeMs: 30_000,
};

/** Anyone a computer is shared with may start it; its owner's credit pays. */
export async function startComputer(id: string): Promise<void> {
  await kumoFetch(`/boxes/${encodeURIComponent(id)}/start`, { method: "POST" });
}

export async function stopComputer(id: string): Promise<void> {
  await kumoFetch(`/boxes/${encodeURIComponent(id)}/stop`, { method: "POST" });
}
