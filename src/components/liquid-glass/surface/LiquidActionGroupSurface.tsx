import { GlassLayer } from "@mftp/liquid-glass/glass-layer";
import { DEFAULT_SURFACE } from "@mftp/liquid-glass/glass-surface";
import { useLayoutEffect } from "react";

import { excludePageFromGlassSnapshot } from "../snapshot-privacy";

/** 同一组动作共用官方 ButtonGroup 玻璃，组内按钮保留原来的事件。 */
export default function LiquidActionGroupSurface() {
  useLayoutEffect(excludePageFromGlassSnapshot, []);
  return (
    <GlassLayer
      material="clear"
      surface={DEFAULT_SURFACE}
      except=":not(body, [data-material-scene])"
    />
  );
}
