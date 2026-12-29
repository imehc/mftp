import { lazy, Suspense } from "react";

import { useLiquidMaterialEffects } from "../MaterialEffects";
import { SurfaceBoundary } from "../SurfaceBoundary";

const LiquidLens = lazy(() => import("./LiquidLens"));

/** 直接生成在原 tablist/radiogroup 中的官方装饰画布，不增加语义或焦点。 */
export function MaterialLens({
  value,
  orientation,
  disabled,
}: {
  value: string | undefined;
  orientation?: "horizontal" | "vertical";
  disabled?: boolean;
}) {
  const liquid = useLiquidMaterialEffects();
  if (!liquid) return null;
  return (
    <SurfaceBoundary>
      <Suspense fallback={null}>
        <LiquidLens
          value={value ?? null}
          orientation={orientation}
          disabled={disabled}
        />
      </Suspense>
    </SurfaceBoundary>
  );
}
