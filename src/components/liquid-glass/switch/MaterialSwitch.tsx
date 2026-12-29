import { lazy, Suspense } from "react";

import { useLiquidMaterialEffects } from "../MaterialEffects";
import { SurfaceBoundary } from "../SurfaceBoundary";

const LiquidSwitch = lazy(() => import("./LiquidSwitch"));

/** Radix 始终持有开关；官方渲染器只读取尺寸、状态和按压。 */
export function MaterialSwitch() {
  const liquid = useLiquidMaterialEffects();
  if (!liquid) return null;
  return (
    <SurfaceBoundary>
      <Suspense fallback={null}>
        <LiquidSwitch />
      </Suspense>
    </SurfaceBoundary>
  );
}
