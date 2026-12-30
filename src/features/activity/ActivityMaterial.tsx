import "./activity-material.css";

import { createContext, type ReactNode, useContext } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { useMaterialScroll } from "~/components/workbench/use-material-scroll";

const ActivityScrollInset = createContext(0);

export function useActivityScrollInset() {
  return useContext(ActivityScrollInset);
}

/** 页签和详情共用绘制协议，后台任务不受正文准备代次影响。 */
export function ActivityMaterial({
  generation,
  scrollGeneration = generation,
  children,
}: {
  generation: string;
  scrollGeneration?: string;
  children: ReactNode;
}) {
  return (
    <MaterialPaintBoundary
      generation={generation}
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-activity-page]"
    >
      <ActivityScrollShell generation={scrollGeneration}>
        {children}
      </ActivityScrollShell>
    </MaterialPaintBoundary>
  );
}

function ActivityScrollShell({
  generation,
  children,
}: {
  generation: string;
  children: ReactNode;
}) {
  const liquid = useLiquidMaterialEffects();
  const { ref, topInset } = useMaterialScroll(liquid, {
    namespace: "activity-scroll",
    shellSelector: "[data-activity-page]",
    scrollerSelector: "[data-activity-scroller]",
    topSelector: "[data-activity-scroll-fixed]",
    generation,
  });
  return (
    <main
      ref={ref}
      data-activity-page=""
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ActivityScrollInset value={topInset}>{children}</ActivityScrollInset>
      <MaterialScrollEdges namespace="activity-scroll" />
    </main>
  );
}
