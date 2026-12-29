import { lazy, Suspense } from "react";

import { useSettingsStore } from "~/store/settings";

import { useLiquidMaterialEffects } from "../MaterialEffects";
import { MaterialLayer } from "../surface/MaterialLayer";
import { SurfaceBoundary } from "../SurfaceBoundary";

const LiquidDialogSurface = lazy(() => import("./LiquidDialogSurface"));

/** 原弹窗持有内容与交互，官方面板在同一边界内覆盖标题、正文和操作区。 */
export function MaterialDialogSurface() {
  const material = useSettingsStore((state) => state.material);
  const liquid = useLiquidMaterialEffects();
  if (material !== "liquid") return <MaterialLayer interactive={false} />;
  return (
    <div aria-hidden="true" data-material-dialog-surface="">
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
