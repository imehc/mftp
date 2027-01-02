import { followGlass } from "@mftp/liquid-glass/glass-layer";
import {
  GlassPopupAnchor,
  GlassPopupSurface,
  useGlassPopup,
} from "@mftp/liquid-glass/glass-popup";
import { DEFAULT_SURFACE } from "@mftp/liquid-glass/glass-surface";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

import { excludePageFromGlassSnapshot } from "../snapshot-privacy";
import { bindPopupPresence } from "./popup-presence";

/** 官方原语直接进入原节点；取样前排除页面，滚动面板保留原裁切和退出。 */
export default function LiquidPopup({
  anchor,
  panel,
  opening,
}: {
  anchor: HTMLElement;
  panel: HTMLElement | null;
  opening: "grow" | "stretch";
}) {
  const popup = useGlassPopup({
    opening,
    surface: DEFAULT_SURFACE,
    tempo: "default",
  });
  const [checked, setChecked] = useState<HTMLElement | null>(null);
  const [scrolling, setScrolling] = useState(false);
  useLayoutEffect(excludePageFromGlassSnapshot, []);
  useLayoutEffect(() => {
    if (!panel) return;

    const measure = () => {
      // 画布会伸出面板形成融合颈部；只检查原内容的布局盒，不能将画布当作溢出。
      const clipped = Array.from(panel.children).some((child) => {
        if (!(child instanceof HTMLElement)) return false;
        const style = getComputedStyle(child);
        if (
          style.display === "none" ||
          style.position === "absolute" ||
          style.position === "fixed"
        )
          return false;
        return (
          child.offsetTop + child.offsetHeight > panel.clientHeight + 1 ||
          child.offsetLeft + child.offsetWidth > panel.clientWidth + 1
        );
      });
      setScrolling(clipped);
      setChecked(panel);
      panel.toggleAttribute("data-material-popup-static", clipped);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    const content = new MutationObserver(measure);
    content.observe(panel, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      content.disconnect();
      panel.removeAttribute("data-material-popup-static");
    };
  }, [panel]);
  const surface = panel && checked === panel && !scrolling ? panel : null;
  useLayoutEffect(() => {
    const original = anchor.getAttribute("data-glass-host");
    anchor.setAttribute("data-glass-host", "");
    anchor.setAttribute("data-material-popup-anchor", "");
    return () => {
      if (original === null) anchor.removeAttribute("data-glass-host");
      else anchor.setAttribute("data-glass-host", original);
      anchor.removeAttribute("data-material-popup-anchor");
      anchor.removeAttribute("data-glass-tempo");
    };
  }, [anchor]);
  useLayoutEffect(() => {
    if (surface) return bindPopupPresence(anchor, surface);
  }, [anchor, surface]);
  useLayoutEffect(() => {
    if (!surface) return;
    // 表单的玻璃子控件跟随面板原版位移与缩放，避免画布停留在上一帧的位置。
    const follow = () => followGlass(surface);
    follow();
    const observer = new MutationObserver(follow);
    observer.observe(surface, {
      attributes: true,
      attributeFilter: ["data-state", "data-glass-popup"],
    });
    return () => observer.disconnect();
  }, [surface]);
  return (
    <>
      {createPortal(<GlassPopupAnchor popup={popup} />, anchor)}
      {surface
        ? createPortal(<GlassPopupSurface popup={popup} />, surface)
        : null}
    </>
  );
}
