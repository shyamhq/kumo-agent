import { useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { DocView } from "@/docs/doc-view";
import { useHosts } from "@/runtime/host-runtime";

/** `/docs/<id>`: a published doc full screen, the link "Open in browser" shares. */
export default function DocRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <DocScreen />
    </HostRouteBootstrapBoundary>
  );
}

function DocScreen() {
  const { t } = useTranslation();
  const { docId } = useLocalSearchParams<{ docId: string }>();
  // The link is served by the daemon that holds the doc, and a page it serves knows that one host
  // (Kumo cut Add host), so the first host is the doc's.
  const host = useHosts()[0];
  return (
    <View style={styles.screen}>
      {host && docId ? (
        <DocView serverId={host.serverId} docId={docId} />
      ) : (
        <Text style={styles.state}>{t("docs.loading")}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  state: {
    color: theme.colors.foregroundMuted,
    padding: theme.spacing[6],
  },
}));
