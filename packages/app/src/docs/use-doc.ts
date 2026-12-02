import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { DocsResponsePayload } from "@getpaseo/protocol/docs/rpc-schemas";
import type { DocCommentOp } from "@getpaseo/protocol/docs/types";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

export function docQueryKey(serverId: string, docId: string) {
  return ["host", serverId, "doc", docId] as const;
}

function unwrap(payload: DocsResponsePayload): DocsResponsePayload {
  if (payload.error) throw new Error(payload.error);
  return payload;
}

// ponytail: polls while a doc is open so other people's comments and an agent's replies arrive;
// a daemon push per doc change if many people keep docs open.
const POLL_MS = 5_000;

/** A published doc and its comments: loaded on open, after each comment change, and every few
 *  seconds while open. */
export function useDoc(serverId: string, docId: string) {
  const client = useHostRuntimeClient(serverId);
  return useFetchQuery({
    queryKey: docQueryKey(serverId, docId),
    queryFn: async () => {
      if (!client) throw new Error("Not connected");
      return unwrap(await client.getDoc(docId));
    },
    enabled: client !== null,
    dataShape: "value",
    staleTimeMs: 0,
    refetchInterval: POLL_MS,
  });
}

/** Adds, resolves or deletes a comment; the daemon answers with the doc as it now stands. */
export function useDocComment(serverId: string, docId: string) {
  const client = useHostRuntimeClient(serverId);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (op: DocCommentOp) => {
      if (!client) throw new Error("Not connected");
      return unwrap(await client.commentDoc(docId, op));
    },
    onSuccess: (payload) => queryClient.setQueryData(docQueryKey(serverId, docId), payload),
  });
}

/** Asks the doc's agent to answer the threads waiting on it. */
export function useSendDocToAgent(serverId: string, docId: string) {
  const client = useHostRuntimeClient(serverId);
  return useMutation({
    mutationFn: async () => {
      if (!client) throw new Error("Not connected");
      const { error } = await client.sendDocToAgent(docId);
      if (error) throw new Error(error);
    },
  });
}
