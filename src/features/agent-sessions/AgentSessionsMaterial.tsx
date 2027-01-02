import "./agent-sessions-material.css";

import type { ReactNode } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";

/** 只协调页面装饰，扫描、分页与会话切换不重新隐藏整页。 */
export function AgentSessionsMaterial({ children }: { children: ReactNode }) {
  return (
    <MaterialPaintBoundary
      generation="agent-sessions"
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-agent-page] > main"
    >
      <div data-agent-page="" className="contents">
        {children}
      </div>
    </MaterialPaintBoundary>
  );
}

/** 列表和详情各自测量真实固定栏，保留独立滚动与阅读位置。 */
export function useAgentPaneScroll(generation?: string) {
  const liquid = useLiquidMaterialEffects();
  const { ref, topInset } = useMaterialScroll(liquid, {
    namespace: "agent-pane-scroll",
    shellSelector: "[data-agent-scroll-pane]",
    scrollerSelector: "[data-agent-pane-scroller]",
    topSelector:
      ":scope > [data-agent-pane-fixed], :scope > [data-agent-pane-notice]",
    footerSelector: ":scope > [data-agent-pane-footer]",
    generation,
  });
  return { ref, topInset, liquid };
}
