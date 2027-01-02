import { GlassLayer, type GlassOptics } from "@mftp/liquid-glass/glass-layer";
import { DEFAULT_SURFACE } from "@mftp/liquid-glass/glass-surface";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { excludePageFromGlassSnapshot } from "../snapshot-privacy";
import type { MaterialBackdrop, MaterialTone } from "./MaterialLayer";

// 固定上游 GlassInput 的 OPTICS；使用原版引擎，不叠加项目色带。
const fieldOptics: GlassOptics = {
  outlineColor: "#000000",
  outlineAlpha: 0.13,
  outlineWidth: 0.85,
  inner: 0.25,
  reflection: 0.25,
  caustic: 0.25,
  rim: 0.75,
  mirror: 0.25,
  saturation: 2,
  shadow: 1.74,
  shadowSoftness: 4.17,
  shadowOffset: 1.82,
  shadowFlush: true,
};

/** 输入组本身作为官方宿主，按压光线才能命中实际输入区域。 */
function LiquidFieldSurface({ disabled }: { disabled: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const group = anchor.current?.closest<HTMLElement>(
      "[data-ui-control=input-group]",
    );
    if (!group) return;
    const original = group.getAttribute("data-glass-host");
    group.setAttribute("data-glass-host", "");
    group.setAttribute("data-material-field-host", "");
    setHost(group);
    return () => {
      if (original === null) group.removeAttribute("data-glass-host");
      else group.setAttribute("data-glass-host", original);
      group.removeAttribute("data-material-field-host");
    };
  }, []);
  return (
    <>
      <span ref={anchor} hidden />
      {host
        ? createPortal(
            <GlassLayer
              material="clear"
              surface={DEFAULT_SURFACE}
              except=":not(body, [data-material-scene])"
              swell={false}
              disabled={disabled}
              tint={0.74}
              blur={3.5}
              optics={fieldOptics}
            />,
            host,
          )
        : null}
    </>
  );
}

/** 保留原生表单语义，材质沿用官方 Button / Input 的默认组合。 */
export default function LiquidControlSurface({
  variant,
  tone,
  disabled,
  backdrop = "auto",
}: {
  variant: "button" | "field";
  tone: MaterialTone;
  disabled: boolean;
  backdrop?: MaterialBackdrop;
}) {
  useLayoutEffect(excludePageFromGlassSnapshot, []);
  const field = variant === "field";
  if (field) return <LiquidFieldSurface disabled={disabled} />;
  return (
    <GlassLayer
      material={!field && tone === "primary" ? "tinted" : "clear"}
      surface={DEFAULT_SURFACE}
      // 默认保留管理面板的局部中性底，清透面板可显式沿用页面的纯装饰色场。
      backdrop={
        backdrop === "scene"
          ? undefined
          : "[data-material-panel] [data-material-backdrop]"
      }
      except=":not(body, [data-material-scene], [data-material-backdrop])"
      trigger="button, a, [role=slider]"
      pull={false}
      disabled={disabled}
    />
  );
}
