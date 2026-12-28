import { type Query, useIsMutating, useMutation } from "@tanstack/react-query";
import { LogIn, LogOut } from "lucide-react-native";
import { useCallback, useEffect, useState, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AppState, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsDetailRow, SettingsRow } from "@/components/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { queryClient } from "@/data/query-client";
import { getHostRuntimeStore, useHostRegistryLoaded, useHosts } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  computersQuery,
  deleteAccount,
  failureSentence,
  KumoSignedOutError,
  signIn,
  signOut,
  signedInQuery,
  stopComputer,
} from "./api";
import { kumo } from "./config";
import { WelcomeComputer } from "./computer-mark";
import { useKumoHost } from "./wake";
import { useNavigation } from "expo-router/react-navigation";
import { Redirect, useRouter } from "expo-router";
import { buildOpenProjectRoute, buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { ComputerPicker } from "./picker";
import { syncComputers } from "./sync";
import { type Computer, kumoHostsByHandle } from "./plan";

const NO_COMPUTERS: readonly Computer[] = [];

/**
 * Kumo can't tell the phone when a computer starts, stops or is shared, so the list is polled
 * while the app is open: every few seconds while one is starting, half a minute otherwise.
 */
function refetchInterval(query: Query<Computer[]>): number {
  const starting = query.state.data?.some((computer) => computer.status === "provisioning");
  return starting ? 3_000 : 30_000;
}

function refreshKumo(): void {
  void queryClient.invalidateQueries({ queryKey: ["kumo"] });
}

/**
 * Keeps the host list in step with the person's Kumo computers: on sign-in, whenever the app
 * comes back to the foreground, and whenever a poll brings a change. Signed out, every Kumo
 * host goes.
 */
export function KumoSync() {
  const signedIn = useFetchQuery(signedInQuery).data;
  const registryLoaded = useHostRegistryLoaded();
  const computers = useFetchQuery({
    ...computersQuery,
    enabled: signedIn === true,
    refetchInterval,
  }).data;
  const target = signedIn === false ? NO_COMPUTERS : computers;

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshKumo();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!registryLoaded || !target) return;
    void syncComputers(getHostRuntimeStore(), target);
  }, [registryLoaded, target]);

  return null;
}

function SignOutRow() {
  const { t } = useTranslation();
  const { mutate, isPending, error } = useMutation({ mutationFn: signOut });
  const leave = useCallback(() => mutate(), [mutate]);
  return (
    <SettingsRow label={t("kumo.title")} error={failureSentence(error, t)}>
      <Button
        variant="outline"
        size="sm"
        leftIcon={LogOut}
        loading={isPending}
        onPress={leave}
        testID="kumo-sign-out"
      >
        {t("kumo.signOut")}
      </Button>
    </SettingsRow>
  );
}

const stopKey = (serverId: string) => ["kumo", "stop", serverId];

export function useComputerStopping(serverId: string) {
  return useIsMutating({ mutationKey: stopKey(serverId) }) > 0;
}

export function ComputerPower({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const computer = useKumoHost(serverId)?.computer;
  const isPending = useComputerStopping(serverId);
  const { mutate, error } = useMutation({
    mutationKey: stopKey(serverId),
    mutationFn: stopComputer,
    onSuccess: async () => {
      // Leave the settings route before reconciliation removes its host.
      if (navigation.isFocused()) {
        if (router.canGoBack()) router.back();
        else router.replace(buildOpenProjectRoute());
      }
      await queryClient.invalidateQueries({ queryKey: computersQuery.queryKey });
    },
  });
  const stop = useCallback(async () => {
    if (!computer || isPending) return;
    const confirmed = await confirmDialog({
      title: t("kumo.stopTitle", { handle: computer.handle }),
      message: t("kumo.stopHint"),
      confirmLabel: t("kumo.stop"),
      cancelLabel: t("common.actions.cancel"),
      destructive: true,
    });
    if (!confirmed || queryClient.isMutating({ mutationKey: stopKey(serverId) })) return;
    const current = queryClient
      .getQueryData<Computer[]>(computersQuery.queryKey)
      ?.find((c) => c.id === computer.id);
    if (
      current?.role !== "owner" ||
      current.status !== "ready" ||
      kumoHostsByHandle(getHostRuntimeStore().getHosts()).get(current.handle)?.serverId !== serverId
    )
      return;
    mutate(current.id);
  }, [computer, isPending, mutate, serverId, t]);
  if (computer?.role !== "owner" || computer.status !== "ready") return null;
  return (
    <SettingsCard>
      <SettingsRow
        label={t("kumo.stop")}
        hint={t("kumo.stopHint")}
        error={failureSentence(error, t)}
      >
        <Button
          variant="destructive"
          size="sm"
          loading={isPending}
          onPress={stop}
          testID="kumo-stop"
        >
          {t("kumo.stop")}
        </Button>
      </SettingsRow>
    </SettingsCard>
  );
}

export function ComputerHome({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const signedIn = useFetchQuery(signedInQuery).data;
  const hosts = useHosts();
  const { data, error } = useFetchQuery({ ...computersQuery, enabled: false });
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const show = useCallback(() => setOpen(true), []);
  const settings = useCallback(
    (id: string) => router.push(buildSettingsHostSectionRoute(id, "host")),
    [router],
  );
  if (hosts.length && !open) return children;
  if (!signedIn)
    return signedIn === false ? (
      <View style={styles.home}>
        <SignedOut />
      </View>
    ) : null;
  let title = t("common.loading");
  if (error) title = t("kumo.errors.generic");
  else if (data) {
    title = t("kumo.noneRunning");
    if (!data.length) title = t("kumo.empty");
    if (data.some((c) => c.status === "provisioning")) title = t("kumo.status.starting");
    if (data.some((c) => c.status === "ready")) title = t("agentPanel.states.reconnecting");
  }
  return (
    <ComputerPicker
      hosts={hosts}
      value=""
      onSelect={settings}
      onOpenHostSettings={settings}
      open={open}
      onOpenChange={setOpen}
      anchorRef={anchorRef}
    >
      <View style={styles.home}>
        <WelcomeComputer />
        <Text accessibilityLiveRegion="polite" style={styles.groupTitle}>
          {title}
        </Text>
        <View ref={anchorRef} style={styles.trigger}>
          <Button variant="default" size="md" style={styles.open} onPress={show}>
            {t("kumo.viewComputers")}
          </Button>
        </View>
      </View>
    </ComputerPicker>
  );
}

function SignedOut() {
  const { t } = useTranslation();
  const enter = useMutation({ mutationFn: signIn });
  const failure = failureSentence(enter.error, t);
  const { mutate: mutateSignIn } = enter;
  const handleSignIn = useCallback(() => mutateSignIn(), [mutateSignIn]);

  return (
    <View style={styles.section}>
      <Button
        variant="default"
        leftIcon={LogIn}
        loading={enter.isPending}
        onPress={handleSignIn}
        testID="kumo-sign-in"
      >
        {t("kumo.signIn")}
      </Button>
      {failure ? <Text style={styles.error}>{failure}</Text> : null}
    </View>
  );
}

export function KumoSection({ welcome = false }: { welcome?: boolean } = {}) {
  const { t } = useTranslation();
  const signedIn = useFetchQuery(signedInQuery).data;
  if (signedIn === undefined) return null;
  if (signedIn) return welcome ? <Redirect href={buildOpenProjectRoute()} /> : null;
  if (!welcome) return <SignedOut />;
  return (
    <View style={styles.feature}>
      <WelcomeComputer />
      <Text style={styles.groupTitle}>{t("onboarding.title")}</Text>
      <SignedOut />
    </View>
  );
}

function DeleteAccountRow() {
  const { t } = useTranslation();
  // Alerts, not row text: once the session is gone the row unmounts, and a success and an
  // expired session would both leave nothing behind to read.
  const remove = useMutation({
    mutationFn: deleteAccount,
    onSuccess: () => Alert.alert(t("kumo.account.deleted")),
    onError: (error) => {
      if (error instanceof KumoSignedOutError) Alert.alert(t("kumo.account.signInToDelete"));
    },
  });
  const { mutate } = remove;
  const handleDelete = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("kumo.account.deleteTitle"),
      message: t("kumo.account.deleteMessage", { email: kumo.supportEmail }),
      confirmLabel: t("kumo.account.delete"),
      cancelLabel: t("common.actions.cancel"),
      destructive: true,
    });
    if (confirmed) mutate();
  }, [mutate, t]);

  return (
    <SettingsRow
      label={t("kumo.account.delete")}
      hint={t("kumo.account.deleteHint")}
      error={failureSentence(remove.error, t)}
      testID="kumo-delete-account-row"
    >
      <Button
        variant="outline"
        size="sm"
        loading={remove.isPending}
        onPress={handleDelete}
        testID="kumo-delete-account"
      >
        {t("kumo.account.deleteButton")}
      </Button>
    </SettingsRow>
  );
}

const openPage = (url: string) => () => void openExternalUrl(url).catch(console.error);
const openPrivacy = openPage(kumo.pages.privacy);
const openTerms = openPage(kumo.pages.terms);
const openSupport = openPage(kumo.pages.support);

/**
 * Kumo's pages the App Store asks for inside the app, and deleting the Kumo account, for the
 * About settings. Signed out, there is no account to delete.
 */
export function KumoAccountSection() {
  const { t } = useTranslation();
  const signedIn = useFetchQuery(signedInQuery).data;

  return (
    <SettingsSection title={t("kumo.title")}>
      <SettingsCard testID="kumo-account-section">
        <SettingsDetailRow label={t("kumo.account.privacy")} onPress={openPrivacy} external />
        <SettingsDetailRow label={t("kumo.account.terms")} onPress={openTerms} external />
        <SettingsDetailRow
          label={t("kumo.account.support")}
          summary={kumo.supportEmail}
          onPress={openSupport}
          external
        />
        {signedIn ? (
          <>
            <SignOutRow />
            <DeleteAccountRow />
          </>
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  home: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[6],
    padding: theme.spacing[6],
    paddingBottom: theme.spacing[12],
  },
  trigger: { width: "100%", maxWidth: 380 },
  open: { minHeight: 52, borderRadius: theme.borderRadius["2xl"] },
  feature: { alignItems: "center", gap: theme.spacing[6] },
  groupTitle: {
    textAlign: "center",
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
  },
  section: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
}));
