import { useLayoutEffect, useState } from "react";

interface MaterialScrollOptions {
  namespace: string;
  shellSelector: string;
  scrollerSelector: string;
  topSelector: string;
  footerSelector?: string;
  pinnedSelector?: string;
  generation?: string;
}

/** 共用固定栏测量、连续边缘和清理；各布局持有自己的滚动节点。 */
export function useMaterialScroll(
  enabled: boolean,
  {
    namespace,
    shellSelector,
    scrollerSelector,
    topSelector,
    footerSelector,
    pinnedSelector,
    generation,
  }: MaterialScrollOptions,
) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [topInset, setTopInset] = useState(0);

  useLayoutEffect(() => {
    if (!enabled || !root) return;
    const shell = root.closest<HTMLElement>(shellSelector) ?? root;
    let header: HTMLElement | null = null;
    let top: HTMLElement[] = [];
    let footer: HTMLElement | null = null;
    let pinned: HTMLElement | null = null;
    let scroller: HTMLElement | null = null;
    let observed: Element[] = [];
    let fadeDistance = 32;
    let hasTopBar = false;

    function updateEdges() {
      if (!root || !scroller) return;
      root.style.setProperty(
        "--" + namespace + "-top-strength",
        String(
          hasTopBar
            ? Math.min(1, Math.max(0, scroller.scrollTop) / fadeDistance)
            : 0,
        ),
      );
      root.style.setProperty(
        "--" + namespace + "-bottom-strength",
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
      // 保活分栏隐藏时保留上次有效几何，避免归零留白导致滚动位置被裁短。
      if (root.getBoundingClientRect().height === 0) return;
      fadeDistance =
        parseFloat(getComputedStyle(document.documentElement).fontSize) * 2 ||
        32;
      const headerHeight = header?.getBoundingClientRect().height ?? 0;
      shell.style.setProperty(
        "--" + namespace + "-header-height",
        headerHeight + "px",
      );
      const rootTop = root.getBoundingClientRect().top;
      const contentTop = Math.max(
        rootTop,
        header?.getBoundingClientRect().bottom ?? rootTop,
        ...top.map((element) => element.getBoundingClientRect().bottom),
      );
      const inset = Math.max(0, contentTop - rootTop);
      const pinnedHeight = pinned?.getBoundingClientRect().height ?? 0;
      hasTopBar = inset > 0 || pinnedHeight > 0;
      root.style.setProperty("--" + namespace + "-top-inset", inset + "px");
      root.style.setProperty(
        "--" + namespace + "-bottom-inset",
        (footer?.getBoundingClientRect().height ?? 0) + "px",
      );
      root.style.setProperty(
        "--" + namespace + "-pinned-height",
        pinnedHeight + "px",
      );
      setTopInset(inset);
      updateEdges();
    }

    const observer = new ResizeObserver(updateLayout);

    function connect() {
      if (!root) return;
      const nextScroller = root.querySelector<HTMLElement>(scrollerSelector);
      header = shell.querySelector<HTMLElement>(
        ':scope > [data-slot="tool-page-header"]',
      );
      top = Array.from(root.querySelectorAll<HTMLElement>(topSelector));
      footer = footerSelector
        ? root.querySelector<HTMLElement>(footerSelector)
        : null;
      pinned = pinnedSelector
        ? root.querySelector<HTMLElement>(pinnedSelector)
        : null;
      const nextObserved = Array.from(
        new Set(
          [
            root,
            header,
            ...top,
            footer,
            pinned,
            nextScroller,
            nextScroller?.firstElementChild,
          ].filter((element): element is Element => !!element),
        ),
      );
      if (
        scroller === nextScroller &&
        observed.length === nextObserved.length &&
        observed.every((element, index) => element === nextObserved[index])
      )
        return;
      scroller?.removeEventListener("scroll", updateEdges);
      if (observed.length) observer.disconnect();
      scroller = nextScroller;
      observed = nextObserved;
      shell.toggleAttribute("data-" + namespace + "-active", !!scroller);
      for (const element of observed) observer.observe(element);
      scroller?.addEventListener("scroll", updateEdges, { passive: true });
      updateLayout();
    }

    connect();
    // 页签存在延后挂载；结构落定后重新绑定，不能继续监听已卸载的滚动节点。
    const mutation = new MutationObserver(connect);
    mutation.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutation.disconnect();
      scroller?.removeEventListener("scroll", updateEdges);
      shell.removeAttribute("data-" + namespace + "-active");
      shell.style.removeProperty("--" + namespace + "-header-height");
      for (const property of [
        "top-inset",
        "bottom-inset",
        "top-strength",
        "bottom-strength",
        "pinned-height",
      ]) {
        root.style.removeProperty("--" + namespace + "-" + property);
      }
    };
  }, [
    enabled,
    root,
    namespace,
    shellSelector,
    scrollerSelector,
    topSelector,
    footerSelector,
    pinnedSelector,
    generation,
  ]);

  return { ref: setRoot, topInset: enabled ? topInset : 0 };
}
