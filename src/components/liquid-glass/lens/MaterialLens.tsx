import type { GlassSurface } from "@mftp/liquid-glass/glass-surface";
import { lazy, Suspense } from "react";

import { useLiquidMaterialEffects } from "../MaterialEffects";
import { loadLiquidLens } from "../preload";
import { SurfaceBoundary } from "../SurfaceBoundary";

const LiquidLens = lazy(loadLiquidLens);

/** 直接生成在原 tablist/radiogroup 中的官方装饰画布，不增加语义或焦点。 */
export function MaterialLens({
  value,
  orientation,
  disabled,
  surface,
}: {
  value: string | undefined;
  orientation?: "horizontal" | "vertical";
  disabled?: boolean;
  surface?: GlassSurface;
}) {
  const liquid = useLiquidMaterialEffects();
  if (!liquid) return null;
  return (
    <SurfaceBoundary>
      <span
        hidden
        aria-hidden
        data-material-paint={
          surface && surface !== "liquid" ? "lens-track" : "lens"
        }
      />
      <Suspense fallback={null}>
        <LiquidLens
          value={value ?? null}
          orientation={orientation}
          disabled={disabled}
          surface={surface}
        />
      </Suspense>
    </SurfaceBoundary>
  );
}
