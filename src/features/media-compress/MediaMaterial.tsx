import "./media-material.css";

import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

import AppPageLayout from "~/components/AppPageLayout";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import { MediaLiquid } from "./media-liquid";

/** 版式由材质偏好决定，即使绘制降级，也不改变标题栏和工作区位置。 */
export function MediaPage({
  tabs,
  children,
}: {
  tabs: ReactNode;
  children: ReactNode;
}) {
  const desktop = useDesktopLayout();
  const platform = isDesktopPlatform();
  const liquid =
    useSettingsStore((state) => state.material === "liquid") && platform;
  const { ref } = useMaterialScroll(liquid, {
    namespace: "media-scroll",
    shellSelector: "[data-media-page]",
    scrollerSelector: "div:has(> .media-page-content)",
    topSelector: "[data-media-toolbar]",
  });

  const layout = (
    <AppPageLayout
      liquidToolbar
      title={<Trans>媒体处理</Trans>}
      desktopHeaderMode={liquid ? "title-only" : "default"}
      width={liquid ? "full" : "standard"}
      scroll="page"
      bottomInset="scroll"
      contentDensity="compact"
      contentClassName="media-page-content"
      horizontalScroll={!liquid}
      actions={
        !liquid && desktop ? (
          <div className="hidden md:flex">{tabs}</div>
        ) : undefined
      }
      subHeader={
        liquid ? (
          <div
            data-media-toolbar=""
            data-liquid-toolbar=""
            data-material-paint-region=""
            data-window-toolbar={desktop ? "" : undefined}
            data-tauri-drag-region={desktop ? "deep" : undefined}
            className="flex w-full shrink-0 items-center px-4 py-3"
          >
            {tabs}
          </div>
        ) : !desktop ? (
          <div className="border-border/80 bg-canvas/45 flex shrink-0 items-center overflow-x-auto border-b px-3 py-1.5 md:hidden">
            {tabs}
          </div>
        ) : undefined
      }
    >
      {children}
    </AppPageLayout>
  );
  if (!platform) return layout;

  return (
    <MediaLiquid value={liquid}>
      <MaterialPaintBoundary
        generation="media-compress"
        regionSelector="[data-material-paint-region]"
        shellSelector="[data-media-page]"
      >
        <div ref={ref} data-media-page="" className="h-full min-h-0">
          {layout}
          <MaterialScrollEdges namespace="media-scroll" />
        </div>
      </MaterialPaintBoundary>
    </MediaLiquid>
  );
}
