import "./lan-transfer-material.css";

import type { ComponentProps, ReactNode } from "react";

import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { SurfacePanel } from "~/components/workbench/SurfacePanel";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import { SettingsGroup } from "~/features/settings/SettingsEntry";
import { useSettingsStore } from "~/store/settings";

export function LanTransferMaterial({ children }: { children: ReactNode }) {
  return (
    <MaterialPaintBoundary
      generation="lan-page"
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-lan-page]"
    >
      <LanPageShell>{children}</LanPageShell>
    </MaterialPaintBoundary>
  );
}

/** 页面测量公共固定区；左右栏各自持有实际滚动节点。 */
function LanPageShell({ children }: { children: ReactNode }) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const { ref } = useMaterialScroll(liquid, {
    namespace: "lan-page-scroll",
    shellSelector: "[data-lan-page]",
    scrollerSelector: "[data-lan-master-scroller]",
    topSelector: ":scope > [data-lan-fixed]",
  });
  return (
    <main
      ref={ref}
      data-lan-page=""
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      {children}
    </main>
  );
}

export function LanMasterScrollEdges() {
  return <MaterialScrollEdges namespace="lan-page-scroll" />;
}

/** 设备分组沿用设置页的外置标题与标题栏操作，保留其他材质的原有面板。 */
export function LanDeviceGroup({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return liquid ? (
    <SettingsGroup title={title} action={action}>
      {children}
    </SettingsGroup>
  ) : (
    <SurfacePanel variant="inset" title={title} action={action}>
      {children}
    </SurfacePanel>
  );
}

export function LanScrollPane({
  generation,
  children,
  ...props
}: ComponentProps<"div"> & { generation: string }) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const { ref } = useMaterialScroll(liquid, {
    namespace: "lan-pane-scroll",
    shellSelector: "[data-lan-page]",
    scrollerSelector: "[data-lan-pane-scroller]",
    topSelector: ":scope > [data-lan-pane-fixed]",
    generation,
  });
  return (
    <div ref={ref} data-lan-scroll-pane="" {...props}>
      {children}
      <MaterialScrollEdges namespace="lan-pane-scroll" />
    </div>
  );
}

export function useLanSettingsScroll(open: boolean) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return useMaterialScroll(liquid && open, {
    namespace: "lan-panel-scroll",
    shellSelector: "[data-lan-settings-panel]",
    scrollerSelector: "#lan-settings-form",
    topSelector:
      ":scope > [data-lan-panel-fixed], :scope > [data-slot=sheet-grabber]",
    footerSelector: ":scope > [data-lan-panel-footer]",
  });
}
