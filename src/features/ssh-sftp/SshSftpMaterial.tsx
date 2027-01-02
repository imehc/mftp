import "./ssh-sftp-material.css";

import type { ReactNode } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";

/** 准备区域只覆盖导航和控件，运行中的终端始终保留输入与焦点。 */
export function SshSftpMaterial({
  compact,
  children,
}: {
  compact: boolean;
  children: ReactNode;
}) {
  return (
    <MaterialPaintBoundary
      generation={compact ? "ssh-compact" : "ssh-desktop"}
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-ssh-page]"
    >
      {children}
    </MaterialPaintBoundary>
  );
}

/** 各分栏继续持有自己的滚动节点，固定栏高度与边缘由共享协议测量。 */
export function useSshPaneScroll(generation?: string) {
  const liquid = useLiquidMaterialEffects();
  const { ref, topInset } = useMaterialScroll(liquid, {
    namespace: "ssh-pane-scroll",
    shellSelector: "[data-ssh-scroll-pane]",
    scrollerSelector: "[data-ssh-pane-scroller]",
    topSelector: ":scope > [data-ssh-pane-fixed]",
    footerSelector: ":scope > [data-ssh-pane-footer]",
    pinnedSelector: "[data-ssh-pane-pinned]",
    generation,
  });
  return { ref, topInset, liquid };
}
