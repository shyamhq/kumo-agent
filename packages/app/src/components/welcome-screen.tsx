import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { RotateCw, Settings } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  readInitialDaemonConnectionHint,
  useHosts,
} from "@/runtime/host-runtime";
import { Button } from "@/components/ui/button";
import { resolveAppVersion } from "@/utils/app-version";
import { formatVersionWithPrefix } from "@/desktop/updates/desktop-updates";
import { buildOpenProjectRoute } from "@/utils/host-routes";
import { KumoLogo } from "@/components/icons/kumo-logo";
import { isWeb } from "@/constants/platform";
import { KumoSection } from "@/kumo/section";

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  scrollView: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    padding: theme.spacing[6],
    paddingBottom: 0,
    alignItems: "center",
  },
  content: {
    width: "100%",
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  brand: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
    letterSpacing: -0.5,
  },
  gear: { minHeight: 44, minWidth: 44, backgroundColor: theme.colors.surface2 },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  copyBlock: {
    alignItems: "center",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[12],
  },
  versionLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
    marginTop: theme.spacing[6],
  },
  settingsButton: {
    alignSelf: "center",
    marginTop: theme.spacing[6],
  },
}));

function useAnyHostOnline(serverIds: string[]): string | null {
  const runtime = getHostRuntimeStore();
  return useSyncExternalStore(
    (onStoreChange) => runtime.subscribeAll(onStoreChange),
    () => {
      let firstOnlineServerId: string | null = null;
      let firstOnlineAt: string | null = null;
      for (const serverId of serverIds) {
        const snapshot = runtime.getSnapshot(serverId);
        const lastOnlineAt = snapshot?.lastOnlineAt ?? null;
        if (!isHostRuntimeConnected(snapshot) || !lastOnlineAt) {
          continue;
        }
        if (!firstOnlineAt || lastOnlineAt < firstOnlineAt) {
          firstOnlineAt = lastOnlineAt;
          firstOnlineServerId = serverId;
        }
      }
      return firstOnlineServerId;
    },
    () => {
      let firstOnlineServerId: string | null = null;
      let firstOnlineAt: string | null = null;
      for (const serverId of serverIds) {
        const snapshot = runtime.getSnapshot(serverId);
        const lastOnlineAt = snapshot?.lastOnlineAt ?? null;
        if (!isHostRuntimeConnected(snapshot) || !lastOnlineAt) {
          continue;
        }
        if (!firstOnlineAt || lastOnlineAt < firstOnlineAt) {
          firstOnlineAt = lastOnlineAt;
          firstOnlineServerId = serverId;
        }
      }
      return firstOnlineServerId;
    },
  );
}

/**
 * Shown while no host is online. On a Kumo computer that means the page's own kumo-agent hasn't
 * answered yet: the runtime keeps retrying it and this screen moves on by itself once it does. The
 * host isn't saved until it answers, so its name comes from the page the daemon served.
 */
export function WelcomeScreen() {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const appVersionText = formatVersionWithPrefix(resolveAppVersion());
  const hosts = useHosts();
  const anyOnlineServerId = useAnyHostOnline(hosts.map((h) => h.serverId));
  const servedBy = readInitialDaemonConnectionHint()?.label;

  useEffect(() => {
    if (!anyOnlineServerId) return;
    router.replace(buildOpenProjectRoute());
  }, [anyOnlineServerId, router]);

  const handleOpenSettings = useCallback(() => {
    router.push("/settings");
  }, [router]);

  const handleReload = useCallback(() => {
    globalThis.location.reload();
  }, []);

  const scrollContentContainerStyle = useMemo(
    () => [
      styles.container,
      {
        paddingTop: isWeb ? theme.spacing[6] : insets.top + theme.spacing[2],
        paddingBottom: theme.spacing[6] + insets.bottom,
      },
    ],
    [theme.spacing, insets.top, insets.bottom],
  );

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={scrollContentContainerStyle}
        showsVerticalScrollIndicator={false}
        testID="welcome-screen"
      >
        {!isWeb ? (
          <View style={styles.header}>
            <KumoLogo size={34} />
            <Text style={styles.brand}>{t("onboarding.setup.title")}</Text>
            <Button
              variant="ghost"
              style={styles.gear}
              leftIcon={Settings}
              accessibilityLabel={t("onboarding.actions.settings")}
              onPress={handleOpenSettings}
              testID="welcome-open-settings"
            />
          </View>
        ) : null}
        <View style={styles.content}>
          {isWeb ? (
            <>
              <KumoLogo size={96} />
              <View style={styles.copyBlock}>
                <Text style={styles.title}>
                  {servedBy
                    ? t("agentPanel.unavailable.connecting", { serverLabel: servedBy })
                    : t("onboarding.title")}
                </Text>
              </View>

              <Button
                variant="secondary"
                leftIcon={RotateCw}
                onPress={handleReload}
                testID="welcome-reload"
              >
                {t("common.actions.reload")}
              </Button>

              <Button
                variant="ghost"
                leftIcon={Settings}
                onPress={handleOpenSettings}
                style={styles.settingsButton}
                testID="welcome-open-settings"
              >
                {t("onboarding.actions.settings")}
              </Button>
            </>
          ) : (
            <KumoSection welcome />
          )}
        </View>
        <Text style={styles.versionLabel}>{appVersionText}</Text>
      </ScrollView>
    </View>
  );
}
