import type { TFunction } from "i18next";
import { useIsMutating, useMutation } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { HostPicker, HostPickerOption, type HostPickerProps } from "@/components/hosts/host-picker";
import { Combobox, ComboboxItem, type ComboboxProps } from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import {
  getHostRuntimeStore,
  useHosts,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import { useFetchQuery } from "@/data/query";
import { queryClient } from "@/data/query-client";
import { computersQuery, signedInQuery, startComputer, failureSentence } from "./api";
import { KUMO_PLACEHOLDER_PREFIX, computerOptions, type Computer } from "./plan";

export function ComputerPicker(props: HostPickerProps) {
  const signedIn = useFetchQuery(signedInQuery).data;
  return signedIn ? <AccountPicker {...props} /> : <HostPicker {...props} />;
}

function computerStatus(t: TFunction, computer: Computer, online: boolean, starting = false) {
  let status = t("agentPanel.states.reconnecting");
  if (starting || computer.status === "provisioning") status = t("kumo.status.starting");
  else if (computer.status === "stopped") status = t("kumo.status.stopped");
  else if (computer.status === "failed") status = t("kumo.status.failed");
  else if (online) status = t("kumo.running");
  else if (computer.asleep) status = t("kumo.sleeping");
  return computer.role === "member" ? status + " · " + t("kumo.shared") : status;
}

function AccountPicker(props: HostPickerProps) {
  const { open, onOpenChange, onSelect, onOpenHostSettings, hostOptionTestID } = props;
  const { t } = useTranslation();
  const hosts = useHosts();
  const { data, error, refetch } = useFetchQuery({ ...computersQuery, enabled: open });
  const ids = useMemo(() => (open ? hosts.map((h) => h.serverId) : []), [open, hosts]);
  const statuses = useHostRuntimeConnectionStatuses(ids);
  const options = useMemo(
    () => (open ? computerOptions(data ?? [], hosts) : []),
    [open, data, hosts],
  );
  const current = options.find((row) => row.serverId === props.value);
  const byId = useMemo(
    () =>
      new Map(
        options.map((row) => {
          const { serverId, computer } = row;
          const online = !!serverId && statuses.get(serverId) === "online";
          // Settings can inspect offline hosts. Workspaces need an online daemon with its final ID.
          const available =
            !computer ||
            onOpenHostSettings ||
            (online && !serverId.startsWith(KUMO_PLACEHOLDER_PREFIX));
          return [row.id, { ...row, online, target: available ? serverId : undefined }];
        }),
      ),
    [options, statuses, onOpenHostSettings],
  );
  const select = useCallback(
    (id: string) => {
      const target = byId.get(id)?.target;
      if (!target) return;
      (onOpenHostSettings ?? onSelect)(target);
      onOpenChange(false);
    },
    [byId, onSelect, onOpenChange, onOpenHostSettings],
  );
  const renderOption = useCallback<NonNullable<ComboboxProps["renderOption"]>>(
    ({ option, ...item }) => {
      const row = byId.get(option.id);
      if (!row) return <View />;
      const { computer, target, online } = row;
      if (!target && computer) return <PowerRow {...row} computer={computer} stale={!!error} />;
      if (!target) return <View />;
      return (
        <HostPickerOption
          {...item}
          label={row.label}
          serverId={target}
          description={computer && computerStatus(t, computer, online)}
          showActiveConnection={props.showActiveConnection === true}
          onOpenHostSettings={onOpenHostSettings ? item.onPress : undefined}
          testID={hostOptionTestID?.(target)}
        />
      );
    },
    [byId, error, t, props.showActiveConnection, onOpenHostSettings, hostOptionTestID],
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  let emptyText: string | undefined;
  if (error) emptyText = t("kumo.errors.generic");
  else if (!data) emptyText = t("common.loading");
  else if (!options.length) emptyText = t("kumo.empty");
  const footer = useMemo(
    () =>
      error ? (
        <View>
          {options.length > 0 ? (
            <Text style={styles.error} accessibilityRole="alert">
              {t("kumo.errors.generic")}
            </Text>
          ) : null}
          <Button variant="secondary" onPress={retry}>
            {t("common.actions.retry")}
          </Button>
        </View>
      ) : undefined,
    [error, retry, t, options.length],
  );
  return (
    <>
      {props.children}
      <Combobox
        title={t("kumo.computers")}
        options={options}
        renderOption={renderOption}
        value={current?.id ?? ""}
        onSelect={select}
        keepOpenOnSelect
        open={open}
        onOpenChange={onOpenChange}
        anchorRef={props.anchorRef}
        desktopPlacement={props.desktopPlacement}
        desktopMinWidth={props.desktopMinWidth}
        searchable={options.length > 10}
        searchPlaceholder={t("common.actions.search")}
        emptyText={emptyText}
        footer={footer}
      />
    </>
  );
}

function PowerRow({
  computer,
  label,
  serverId,
  stale,
}: {
  computer: Computer;
  label: string;
  serverId?: string;
  stale: boolean;
}) {
  const { t } = useTranslation();
  const mutationKey = useMemo(() => ["kumo", "start", computer.id], [computer.id]);
  const pending = useIsMutating({ mutationKey }) > 0;
  const { mutate, error } = useMutation({
    mutationKey,
    mutationFn: () => startComputer(computer.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: computersQuery.queryKey }),
  });
  const canStart = !stale && (computer.status === "stopped" || computer.status === "failed");
  const start = useCallback(() => {
    if (serverId) {
      void getHostRuntimeStore().retryConnection(serverId);
      return;
    }
    if (canStart && !queryClient.isMutating({ mutationKey })) mutate();
  }, [mutate, mutationKey, serverId, canStart]);
  const failure = canStart ? failureSentence(error, t) : undefined;
  const action = useMemo(
    () =>
      canStart ? (
        <Button
          variant="secondary"
          loading={pending}
          onPress={start}
          accessibilityLabel={t("kumo.startComputer") + " " + computer.handle}
        >
          {error || computer.status === "failed" ? t("common.actions.retry") : t("kumo.start")}
        </Button>
      ) : undefined,
    [canStart, computer.handle, computer.status, error, pending, start, t],
  );
  return (
    <View accessibilityLiveRegion="polite">
      <ComboboxItem
        label={label}
        description={computerStatus(t, computer, false, pending)}
        disabled={(!serverId && !canStart) || pending}
        onPress={start}
        trailingAction={action}
      />
      {failure ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {failure}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  error: { color: theme.colors.destructive, padding: theme.spacing[3] },
}));
