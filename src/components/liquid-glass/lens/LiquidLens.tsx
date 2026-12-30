import { GlassLayer } from "@mftp/liquid-glass/glass-layer";
import { GlassLens, type GlassLensProps } from "@mftp/liquid-glass/glass-lens";
import { useEffect, useLayoutEffect, useRef } from "react";

import { excludePageFromGlassSnapshot } from "../snapshot-privacy";
import { guardLensTouchClick } from "./lens-gestures";

export default function LiquidLens({
  surface = "liquid",
  ...props
}: GlassLensProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(excludePageFromGlassSnapshot, []);
  useLayoutEffect(() => {
    const root = anchor.current?.parentElement;
    if (root) return guardLensTouchClick(root);
  }, []);
  useEffect(() => {
    // 透镜静止时沿用上游静态选中态，没有待绘制的透镜；初始化后即可展示。
    const marker = anchor.current;
    marker?.setAttribute("data-ready", "");
    return () => marker?.removeAttribute("data-ready");
  }, []);
  return (
    <>
      <span hidden aria-hidden ref={anchor} data-material-lens="" />
      {surface !== "liquid" ? (
        <GlassLayer
          surface={surface}
          swell={false}
          optics={{ pointerLight: false }}
          except=":not(body, [data-material-scene])"
        />
      ) : null}
      <GlassLens {...props} surface={surface} />
    </>
  );
}
