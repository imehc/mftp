import { useLayoutEffect, useState } from "react";

/** 虚拟内容前的真实留白参与计量，固定栏和异步任务卡变化时重新定位。 */
export function useVirtualScrollMargin(
  scroller: HTMLElement | null,
  enabled: boolean,
  topInset: number,
) {
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [margin, setMargin] = useState(0);

  useLayoutEffect(() => {
    if (!enabled || !scroller || !content) return;

    function measure() {
      if (!scroller || !content) return;
      if (scroller.getBoundingClientRect().height === 0) return;
      setMargin(
        Math.max(
          0,
          content.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top +
            scroller.scrollTop -
            scroller.clientTop,
        ),
      );
    }

    const resize = new ResizeObserver(measure);

    function observe() {
      resize.disconnect();
      for (const node of new Set([
        scroller,
        content,
        content?.parentElement,
        ...Array.from(scroller?.children ?? []),
      ])) {
        if (node) resize.observe(node);
      }
      measure();
    }

    observe();
    const mutation = new MutationObserver(observe);
    mutation.observe(scroller, { childList: true });
    return () => {
      resize.disconnect();
      mutation.disconnect();
    };
  }, [scroller, content, enabled, topInset]);

  return { ref: setContent, margin: enabled ? margin : 0 };
}
