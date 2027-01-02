import "./poetry-material.css";

import { cn } from "cn";
import type { ReactNode } from "react";

import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import { isDesktopPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

import { PoetryLiquid } from "./poetry-material";

export function useDesktopPoetryMaterial() {
  const material = useSettingsStore((state) => state.material);
  return material === "liquid" && isDesktopPlatform();
}

/** 材质只改变壳体标记，保持查询、朗读和译文草稿在同一棵树上。 */
export default function PoetryPage({
  page,
  children,
}: {
  page: "library" | "detail" | "manage";
  children: ReactNode;
}) {
  const liquid = useDesktopPoetryMaterial();
  const main = (
    <main
      data-poetry-page={liquid ? page : undefined}
      data-material-paint-region={liquid ? "" : undefined}
      data-bottom-inset="scroll"
      className={cn(
        "ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col",
        (liquid || page !== "detail") && "overflow-hidden",
      )}
    >
      {children}
    </main>
  );
  if (!isDesktopPlatform()) return main;
  return (
    <PoetryLiquid value={liquid}>
      <MaterialPaintBoundary
        generation={page}
        regionSelector="[data-material-paint-region]"
        shellSelector="[data-poetry-page]"
      >
        {main}
      </MaterialPaintBoundary>
    </PoetryLiquid>
  );
}
