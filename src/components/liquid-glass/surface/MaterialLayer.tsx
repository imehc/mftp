import { lazy, Suspense } from "react";

import { useSettingsStore } from "~/store/settings";

import { useMaterialEffectsEnabled } from "../MaterialEffects";
import { loadLiquidControl, loadLiquidSurface } from "../preload";
import { SurfaceBoundary } from "../SurfaceBoundary";

const LiquidSurface = lazy(loadLiquidSurface);
const LiquidControlSurface = lazy(loadLiquidControl);

export type MaterialTone =
  "neutral" | "primary" | "soft" | "destructive" | "secondary";

export type MaterialBackdrop = "auto" | "scene";

export type MaterialLayerVariant =
  "control" | "selection" | "search" | "button" | "field";

/** 作为原控件的装饰层，只取样专用色带或独立装饰色场，不接收业务内容。 */
export function MaterialLayer({
  tone = "neutral",
  interactive = true,
  disabled = false,
  staticOnly = false,
  variant = "control",
  backdrop = "auto",
}: {
  tone?: MaterialTone;
  interactive?: boolean;
  disabled?: boolean;
  staticOnly?: boolean;
  variant?: MaterialLayerVariant;
  backdrop?: MaterialBackdrop;
} = {}) {
  const material = useSettingsStore((state) => state.material);
  const effects = useMaterialEffectsEnabled();
  const liquid = effects && !staticOnly && material === "liquid";
  if (material === "standard") return null;

  return (
    <span
      aria-hidden="true"
      data-material-backdrop=""
      data-material-tone={tone}
      data-material-variant={variant}
    >
      <span data-material-band="" />
      <span
        data-material-face=""
        data-glass-host={liquid ? "" : undefined}
        data-material-paint={
          liquid && !disabled
            ? variant === "field"
              ? "field"
              : "layer"
            : undefined
        }
      >
        {liquid ? (
          <SurfaceBoundary>
            <Suspense fallback={null}>
              {variant === "button" || variant === "field" ? (
                <LiquidControlSurface
                  variant={variant}
                  tone={tone}
                  disabled={disabled}
                  backdrop={backdrop}
                />
              ) : (
                <LiquidSurface
                  interactive={interactive}
                  disabled={disabled}
                  variant={variant}
                />
              )}
            </Suspense>
          </SurfaceBoundary>
        ) : null}
      </span>
    </span>
  );
}
