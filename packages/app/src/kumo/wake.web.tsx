import type { AgentScreenReadySyncState } from "@/hooks/use-agent-screen-state-machine";

export function useKumoChatSync(_serverId: string, sync: AgentScreenReadySyncState | null) {
  return { submitDisabled: false, notice: null, toastSync: sync };
}

export function useKumoHost(): { handle: string; asleep: boolean } | undefined {
  return undefined;
}

export function KumoWake({ children }: { children?: React.ReactNode }) {
  return children;
}
