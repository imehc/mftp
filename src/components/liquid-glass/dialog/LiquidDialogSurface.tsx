import { GlassCard } from "@mftp/liquid-glass/glass-card";
import type { GlassOptics } from "@mftp/liquid-glass/glass-layer";
import { usePanelDark } from "@mftp/liquid-glass/glass-surface";
import { useLayoutEffect } from "react";

import { excludePageFromGlassSnapshot } from "../snapshot-privacy";

/** 固定上游 GlassDialog 的面板参数；由原版 GlassCard 绘制整块材质。 */
const pane: GlassOptics = {
  frame: true,
  borderColor: "#000000",
  borderAlpha: 0,
  frostMix: 0.89,
  frostEdge: 1.15,
  bendDepth: 0.7,
  bendCurve: 12,
};

export default function LiquidDialogSurface() {
  const panel = usePanelDark();
  useLayoutEffect(excludePageFromGlassSnapshot, []);
  return (
    <GlassCard
      surface="liquid"
      tint={0.6}
      blur={10.25}
      optics={{
        ...pane,
        dark: {
          borderColor: "#ffffff",
          borderAlpha: 0,
          tintColor: panel.color,
          tint: panel.tint,
        },
      }}
      className="pointer-events-none absolute inset-0 rounded-[inherit]"
    />
  );
}
