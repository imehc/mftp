import { GlassLens, type GlassLensProps } from "@mftp/liquid-glass/glass-lens";
import { useLayoutEffect, useRef } from "react";

import { excludePageFromGlassSnapshot } from "../snapshot-privacy";
import { guardLensTouchClick } from "./lens-gestures";

export default function LiquidLens(props: GlassLensProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(excludePageFromGlassSnapshot, []);
  useLayoutEffect(() => {
    const root = anchor.current?.parentElement;
    if (root) return guardLensTouchClick(root);
  }, []);
  return (
    <>
      <span hidden aria-hidden ref={anchor} />
      <GlassLens {...props} surface="liquid" />
    </>
  );
}
