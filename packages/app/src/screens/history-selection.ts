import type { AggregatedAgent } from "@/hooks/use-aggregated-agents";
import type { NavigateToAgentInput } from "@/utils/navigate-to-agent";

export function createHistorySelection(
  open: (target: NavigateToAgentInput) => void,
  keyboard: { isVisible(): boolean; dismiss(): void },
) {
  let pending: NavigateToAgentInput | null = null;

  function keyboardDidHide() {
    if (!pending) return;
    const target = pending;
    pending = null;
    open(target);
  }

  return {
    select({
      serverId,
      id,
      workspaceId,
    }: Pick<AggregatedAgent, "serverId" | "id" | "workspaceId">) {
      if (pending) return;
      pending = { serverId, agentId: id, workspaceId, pin: true };
      // Opening mid-dismiss can leave the chat lifted above an invisible keyboard.
      if (keyboard.isVisible()) keyboard.dismiss();
      else keyboardDidHide();
    },
    keyboardDidHide,
    cancel() {
      pending = null;
    },
  };
}
