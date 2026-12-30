import { useLayoutEffect, useState } from "react";

/** 固定栏保留原有占位，液态模式下正文延伸到标题与操作栏后方。 */
export function useSettingsScroll(enabled: boolean) {
  const [root, setRoot] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!enabled || !root) return;

    const shell =
      root.closest<HTMLElement>("[data-settings-scroll-shell]") ?? root;
    const header = shell.querySelector<HTMLElement>(
      ':scope > [data-slot="tool-page-header"]',
    );
    const tabs = root.querySelector<HTMLElement>("[data-settings-scroll-tabs]");
    const footer = root.querySelector<HTMLElement>(
      "[data-settings-scroll-footer]",
    );
    const scroller = root.querySelector<HTMLElement>(
      "[data-settings-scroll-content] > div",
    );
    if (!scroller) return;
    shell.setAttribute("data-settings-scroll-active", "");
    let fadeDistance = 32;

    function updateEdges() {
      if (!root || !scroller) return;
      root.style.setProperty(
        "--settings-scroll-top-strength",
        String(Math.min(1, Math.max(0, scroller.scrollTop) / fadeDistance)),
      );
      root.style.setProperty(
        "--settings-scroll-bottom-strength",
        String(
          Math.min(
            1,
            Math.max(
              0,
              scroller.scrollHeight -
                scroller.clientHeight -
                scroller.scrollTop,
            ) / fadeDistance,
          ),
        ),
      );
    }

    function updateLayout() {
      if (!root) return;
      fadeDistance =
        parseFloat(getComputedStyle(document.documentElement).fontSize) * 2 ||
        32;
      shell.style.setProperty(
        "--settings-scroll-header-height",
        `${header?.getBoundingClientRect().height ?? 0}px`,
      );
      const rootTop = root.getBoundingClientRect().top;
      const contentTop =
        (tabs ?? header)?.getBoundingClientRect().bottom ?? rootTop;
      root.style.setProperty(
        "--settings-scroll-top-inset",
        `${Math.max(0, contentTop - rootTop)}px`,
      );
      root.style.setProperty(
        "--settings-scroll-bottom-inset",
        `${footer?.getBoundingClientRect().height ?? 0}px`,
      );
      updateEdges();
    }

    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    for (const element of [
      header,
      tabs,
      footer,
      scroller,
      scroller.firstElementChild,
    ]) {
      if (element) observer.observe(element);
    }
    scroller.addEventListener("scroll", updateEdges, { passive: true });

    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", updateEdges);
      shell.removeAttribute("data-settings-scroll-active");
      shell.style.removeProperty("--settings-scroll-header-height");
      for (const property of [
        "top-inset",
        "bottom-inset",
        "top-strength",
        "bottom-strength",
      ]) {
        root.style.removeProperty(`--settings-scroll-${property}`);
      }
    };
  }, [enabled, root]);

  return setRoot;
}
