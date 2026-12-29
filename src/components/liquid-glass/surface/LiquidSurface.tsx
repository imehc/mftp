import { GlassLayer, type GlassOptics } from "@mftp/liquid-glass/glass-layer";
import { GlassSurfaceProvider } from "@mftp/liquid-glass/glass-surface";
import { useLayoutEffect } from "react";

import { excludePageFromGlassSnapshot } from "../snapshot-privacy";
import type { MaterialLayerVariant } from "./MaterialLayer";

const optics: GlassOptics = {
  bendMode: "bezel",
  bendDepth: 0.78,
  refraction: 1.6,
  zoom: 1.12,
  rimShine: 0.94,
  saturation: 1.28,
  outlineAlpha: 0.12,
  outlineColor: "#234678",
  shadow: 0.65,
  shadowOffset: 0.6,
  dark: { tint: 0.48, outlineColor: "#a5caff", outlineAlpha: 0.35 },
};

/** 沿用 P0 样板的导航选中态参数，不使用控件内部的彩色色带。 */
const selectionOptics: GlassOptics = {
  rim: 1.15,
  refraction: 1.4,
  shadow: 0.55,
  pointerLight: false,
  dark: { tint: 0.48, tintColor: "#1e538d" },
};

export default function LiquidSurface({
  interactive,
  disabled,
  variant,
}: {
  interactive: boolean;
  disabled: boolean;
  variant: MaterialLayerVariant;
}) {
  const selection = variant === "selection";
  const scene = variant !== "control";
  useLayoutEffect(() => {
    if (scene) return excludePageFromGlassSnapshot();
  }, [scene]);
  return (
    <GlassSurfaceProvider surface="liquid">
      <GlassLayer
        backdrop={scene ? undefined : "[data-material-backdrop]"}
        except={
          scene
            ? ":not(body, [data-material-scene])"
            : ":not([data-material-backdrop], [data-material-band])"
        }
        trigger="button, a, [role=slider]"
        swell={interactive}
        disabled={disabled}
        pull={false}
        tint={selection ? 0.38 : scene ? 0.28 : 0.46}
        optics={selection ? selectionOptics : scene ? undefined : optics}
      />
    </GlassSurfaceProvider>
  );
}
