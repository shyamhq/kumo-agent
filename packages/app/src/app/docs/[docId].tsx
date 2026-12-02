import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { DocView } from "@/docs/doc-view";
import { useHosts } from "@/runtime/host-runtime";

const ThemedSpinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** `/docs/<id>`: a published doc full screen, the link "Open in browser" shares. */
export default function DocRoute() {
  return (
    <HostRouteBootstrapBoundary>
      <DocScreen />
    </HostRouteBootstrapBoundary>
  );
}

function DocScreen() {
  const { docId } = useLocalSearchParams<{ docId: string }>();
  // The link is served by the daemon that holds the doc, and a page it serves knows that one host
  // (Kumo cut Add host), so the first host is the doc's.
  const host = useHosts()[0];
  return (
    <View style={styles.screen}>
      {host && docId ? (
        <DocView serverId={host.serverId} docId={docId} />
      ) : (
        <ThemedSpinner style={styles.spinner} />
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  spinner: {
    margin: theme.spacing[6],
  },
}));
