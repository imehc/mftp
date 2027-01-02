import "./material-scroll.css";

import type { CSSProperties } from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";

/** 每个滚动视图共用一组透明边缘，无固定底栏时不绘制下边缘。 */
export function MaterialScrollEdges({
  namespace,
  bottom = false,
}: {
  namespace: string;
  bottom?: boolean;
}) {
  const liquid = useLiquidMaterialEffects();
  if (!liquid) return null;
  return (
    <>
      {["top", ...(bottom ? ["bottom"] : [])].map((edge) => (
        <div
          key={edge}
          data-material-scroll-edge={edge}
          {...{ ["data-" + namespace + "-edge"]: edge }}
          aria-hidden
          style={
            {
              "--material-edge-inset":
                "calc(var(--" +
                namespace +
                "-" +
                edge +
                "-inset, 0px) + " +
                (edge === "top"
                  ? "var(--" + namespace + "-pinned-height, 0px)"
                  : "0px") +
                ")",
              "--material-edge-strength":
                "var(--" + namespace + "-" + edge + "-strength, 0)",
            } as CSSProperties
          }
        />
      ))}
    </>
  );
}
