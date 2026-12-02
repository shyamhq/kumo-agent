import { FileText } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import invariant from "tiny-invariant";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import { DocView } from "@/docs/doc-view";
import { useDoc } from "@/docs/use-doc";
import { usePaneContext } from "@/panels/pane-context";
import {
  definePanel,
  type PanelDescriptor,
  type PanelDescriptorContext,
} from "@/panels/panel-registry";

const ThemedFileText = withUnistyles(FileText);

function DocPanel() {
  const { serverId, target } = usePaneContext();
  invariant(target.kind === "doc", "DocPanel requires doc target");
  return <DocView serverId={serverId} docId={target.docId} />;
}

function useDocPanelDescriptor(
  target: Extract<WorkspaceTabTarget, { kind: "doc" }>,
  context: PanelDescriptorContext,
): PanelDescriptor {
  const { t } = useTranslation();
  const title = useDoc(context.serverId, target.docId).data?.doc?.title;
  return {
    label: title ?? t("panels.doc.label"),
    subtitle: t("panels.doc.label"),
    tooltip: title ?? t("panels.doc.label"),
    titleState: title ? "ready" : "loading",
    icon: ThemedFileText,
    statusBucket: null,
  };
}

export const docPanelRegistration = definePanel("doc", {
  component: DocPanel,
  useDescriptor: useDocPanelDescriptor,
});
