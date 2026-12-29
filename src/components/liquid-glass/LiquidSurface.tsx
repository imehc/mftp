import { GlassLayer, type GlassOptics } from "@mftp/liquid-glass/glass-layer";
import { GlassSurfaceProvider } from "@mftp/liquid-glass/glass-surface";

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

export default function LiquidSurface() {
  return (
    <GlassSurfaceProvider surface="liquid">
      <GlassLayer
        backdrop="[data-material-backdrop]"
        except=":not([data-material-backdrop], [data-material-band])"
        trigger="button, a"
        tint={0.46}
        optics={optics}
      />
    </GlassSurfaceProvider>
  );
}
