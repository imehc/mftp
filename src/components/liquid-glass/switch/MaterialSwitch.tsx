import { lazy, type RefObject, Suspense } from "react";

import { useLiquidMaterialEffects } from "../MaterialEffects";
import { loadLiquidSwitch } from "../preload";
import { SurfaceBoundary } from "../SurfaceBoundary";
import type { LiquidSwitchInteraction } from "./use-liquid-switch-drag";

const LiquidSwitch = lazy(loadLiquidSwitch);

/** Radix 持有开关状态，官方渲染器读取尺寸、按压和拖动位置。 */
export function MaterialSwitch({
  interaction,
  subscribeInvalidate,
}: {
  interaction: RefObject<LiquidSwitchInteraction>;
  subscribeInvalidate: (invalidate: () => void) => () => void;
}) {
  const liquid = useLiquidMaterialEffects();
  if (!liquid) return null;
  return (
    <SurfaceBoundary>
      <span hidden aria-hidden data-material-paint="switch" />
      <Suspense fallback={null}>
        <LiquidSwitch
          interaction={interaction}
          subscribeInvalidate={subscribeInvalidate}
        />
      </Suspense>
    </SurfaceBoundary>
  );
}
