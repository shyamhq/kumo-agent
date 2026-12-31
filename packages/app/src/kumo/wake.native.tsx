import { Sunrise } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { showWakeLoading } from "@/utils/daemons";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatus,
  useHosts,
} from "@/runtime/host-runtime";
import type { AgentScreenReadySyncState } from "@/hooks/use-agent-screen-state-machine";
import { StartupSplashScreen } from "@/screens/startup-splash-screen";
import type { Theme } from "@/styles/theme";
import { computersQuery } from "./api";
import { kumoHandleOf } from "./plan";

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const WakeIcon = withUnistyles(Sunrise);
const iconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

// KumoSync owns polling. Identify a Kumo host by its TLS endpoint, never its editable label.
export function useKumoHost(serverId: string) {
  const host = useHosts().find((item) => item.serverId === serverId);
  const computers = useFetchQuery({ ...computersQuery, enabled: false }).data;
  const handle = host?.connections.map(kumoHandleOf).find(Boolean);
  if (!handle) return;
  const computer = computers?.find((item) => item.handle === handle);
  return { handle, computer, asleep: computer?.status === "ready" && computer.asleep === true };
}

// The socket can be online while the saved chat is still catching up, or has been deleted.
export function useKumoChatSync(serverId: string, sync: AgentScreenReadySyncState | null) {
  const computer = useKumoHost(serverId);
  if (!computer || !sync || sync.status === "idle") {
    return { submitDisabled: false, notice: null, toastSync: sync };
  }
  // Quiet tab refreshes and the existing sync error callout need no second notice.
  const show =
    sync.status === "reconnecting" || (sync.status === "catching_up" && sync.ui !== "silent");
  return {
    submitDisabled: true,
    notice: show ? <WakeStatus key={serverId} serverId={serverId} host={computer} /> : null,
    toastSync: null,
  };
}

interface WakeProps {
  serverId: string;
  children?: React.ReactNode;
  /** The route already offers Retry and Manage host. */
  recovery?: boolean;
}

export function KumoWake(props: WakeProps) {
  const host = useKumoHost(props.serverId);
  if (!host) return props.children;
  return <WakeStatus key={props.serverId} {...props} host={host} />;
}

function WakeStatus({
  serverId,
  host: { handle, asleep },
  children,
  recovery,
}: WakeProps & { host: NonNullable<ReturnType<typeof useKumoHost>> }) {
  const { t } = useTranslation();
  const status = useHostRuntimeConnectionStatus(serverId);
  const connected = status === "online";
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    // An existing host without a socket may still be waiting for its next scheduled probe.
    if (!asleep || connected) return;
    const store = getHostRuntimeStore();
    if (!store.getSnapshot(serverId)?.client) void store.retryConnection(serverId);
  }, [asleep, connected, serverId]);
  useEffect(() => {
    if (connected) {
      setSlow(false);
      return;
    }
    if (slow) return;
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [connected, slow]);
  const retry = useCallback(() => {
    setSlow(false);
    void getHostRuntimeStore().retryConnection(serverId);
  }, [serverId]);
  let title = t("agentPanel.unavailable.reconnectingTo", { serverLabel: handle });
  if (asleep) title = t("kumo.waking", { handle });
  if (connected) title = t("agentPanel.states.updating");
  const inline = children === undefined;
  if (!inline) {
    if (connected || (slow && recovery)) return children;
    if (showWakeLoading({ status, asleep, slow })) {
      return recovery ? (
        <StartupSplashScreen />
      ) : (
        <View style={styles.screen}>
          <ThemedLoadingSpinner uniProps={iconColor} />
        </View>
      );
    }
  }
  return (
    <View style={inline ? styles.banner : styles.screen}>
      <WakeIcon size={inline ? 16 : 44} uniProps={iconColor} />
      <View accessibilityLiveRegion="polite" style={inline ? styles.copy : styles.center}>
        <Text
          style={inline ? styles.title : styles.heading}
          accessibilityHint={inline ? t("kumo.savedChat") : undefined}
        >
          {title}
        </Text>
        {!connected && slow ? <Text style={styles.detail}>{t("kumo.slowWake")}</Text> : null}
        {!inline ? <Text style={styles.description}>{t("kumo.status.loadingChats")}</Text> : null}
      </View>
      {!connected && slow ? (
        <Button variant="secondary" size="sm" onPress={retry}>
          {t("common.actions.retry")}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[4],
  },
  center: { alignItems: "center", gap: theme.spacing[2] },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[1],
  },
  copy: { flex: 1, gap: theme.spacing[1] },
  title: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    textAlign: "center",
  },
  description: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  detail: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
