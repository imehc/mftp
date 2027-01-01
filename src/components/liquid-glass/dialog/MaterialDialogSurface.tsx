import { lazy, Suspense } from "react";

import { useSettingsStore } from "~/store/settings";

import { useLiquidMaterialEffects } from "../MaterialEffects";
import { MaterialLayer } from "../surface/MaterialLayer";
import { SurfaceBoundary } from "../SurfaceBoundary";

/** 管理面板在入口可用时预取，避免首次滑入后才替换整面材质。 */
export function preloadLiquidDialogSurface() {
  return import("./LiquidDialogSurface");
}

const LiquidDialogSurface = lazy(preloadLiquidDialogSurface);

/** 原弹窗持有内容与交互，官方面板在同一边界内覆盖标题、正文和操作区。 */
export function MaterialDialogSurface() {
  const material = useSettingsStore((state) => state.material);
  const liquid = useLiquidMaterialEffects();
  if (material !== "liquid") return <MaterialLayer interactive={false} />;
  return (
    <div
      aria-hidden="true"
      data-material-dialog-surface=""
      data-material-paint={liquid ? "dialog" : undefined}
    >
      {liquid ? (
        <SurfaceBoundary>
          <Suspense fallback={null}>
            <LiquidDialogSurface />
          </Suspense>
        </SurfaceBoundary>
      ) : null}
    </div>
  );
}
