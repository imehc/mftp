import { type RefObject, useLayoutEffect } from "react";

import { useSettingsStore } from "~/store/settings";

/** 本次展开后只随内容增高，重新检查时保留高度；长正文仍由独立滚动区承接。 */
export function useUpdaterDialogHeight(
  panel: RefObject<HTMLDivElement | null>,
  open: boolean,
) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    if (!liquid) {
      element.style.removeProperty("--updater-min-height");
      return;
    }
    if (!open) return;
    let height = 0;

    const record = () => {
      const measured = element.offsetHeight;
      if (measured <= height) return;
      height = measured;
      element.style.setProperty("--updater-min-height", `${height}px`);
    };

    record();
    const observer = new ResizeObserver(record);
    observer.observe(element);
    return () => observer.disconnect();
  }, [panel, open, liquid]);
}
