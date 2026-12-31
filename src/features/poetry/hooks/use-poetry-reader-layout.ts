import { useLayoutEffect, useState } from "react";

import { useMaterialScroll } from "~/components/workbench/use-material-scroll";
import { observeRootFontSize } from "~/lib/root-font-size";

import { hasPoetryComparisonSpace } from "../reading-view";
import type { PoetryReadingLayout } from "../store/poetry-store";

/** 按阅读区实际宽度与字号收起分栏，保留用户偏好及挂载中的译文草稿。 */
export function usePoetryReaderLayout(
  liquid: boolean,
  narrow: boolean,
  preferred: PoetryReadingLayout,
) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [roomy, setRoomy] = useState(false);
  const compact = liquid && !roomy;
  const splitMode = !narrow && !compact && preferred === "split";
  const { ref: material } = useMaterialScroll(liquid, {
    namespace: "poetry-read",
    shellSelector: "[data-poetry-reader]",
    scrollerSelector: splitMode
      ? "[data-poetry-original]"
      : "[data-reading-area]",
    topSelector: "[data-reading-bar]",
  });
  const { ref: reference } = useMaterialScroll(liquid && splitMode, {
    namespace: "poetry-ref",
    shellSelector: "[data-reading-reference]",
    scrollerSelector: "[data-reference-body]",
    topSelector: "[data-reference-heading]",
  });

  useLayoutEffect(() => {
    material(root);
    return () => material(null);
  }, [root, material]);

  useLayoutEffect(() => {
    if (!liquid || !root) return;
    let fontSize = 16;

    function measure() {
      const width = root?.getBoundingClientRect().width ?? 0;
      if (width > 0) setRoomy(hasPoetryComparisonSpace(width, fontSize));
    }

    const resize = new ResizeObserver(measure);
    resize.observe(root);
    const stopFont = observeRootFontSize((pixels) => {
      fontSize = pixels;
      measure();
    });
    return () => {
      resize.disconnect();
      stopFont();
    };
  }, [root, liquid]);

  return { reader: setRoot, reference, compact, splitMode };
}
