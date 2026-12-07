import { useEffect, useEffectEvent, useRef } from "react";

/** 以最近的滚动容器为边界；每个游标只触发一次，由调用方控制忙碌和错误状态。 */
export default function ScrollLoadTrigger({
  enabled,
  cursor,
  onLoadMore,
}: {
  enabled: boolean;
  cursor: string | number;
  onLoadMore(): void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const load = useEffectEvent(onLoadMore);
  useEffect(() => {
    const element = target.current;
    if (!enabled || !element) return;
    let root = element.parentElement;
    while (
      root &&
      !/(auto|scroll|overlay)/.test(getComputedStyle(root).overflowY)
    )
      root = root.parentElement;
    let active = true;
    let requested = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          active &&
          !requested &&
          entries.some((entry) => entry.isIntersecting)
        ) {
          requested = true;
          load();
        }
      },
      { root, rootMargin: "0px 0px 200px 0px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [enabled, cursor]);
  return <div ref={target} aria-hidden className="h-px shrink-0" />;
}
