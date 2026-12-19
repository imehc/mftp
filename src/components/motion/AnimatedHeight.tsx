import { cn } from "cn";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

import { prefersReducedMotion } from "~/lib/motion";

const HEIGHT_DURATION_MS = 220;
const HEIGHT_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const FADE_DURATION_MS = 160;

/**
 * 平滑高度过渡容器：
 * 适用于 Tab 切换、模式切换、表单分支展开等会改变容器高度的场景，
 * 避免底栏或抽屉顶栏在 `layoutId` 滑块运动途中瞬间跳动产生割裂感。
 *
 * - 常规输入/滚动期间零重渲染，仅在 `transitionKey` 变化时从旧高度平滑过渡到新高度；
 * - 动画结束后立即恢复自然高度与 `overflow`，不裁切焦点环或内嵌浮层；
 * - 严格遵守 `prefers-reduced-motion: reduce`。
 */
export function AnimatedHeight({
  transitionKey,
  children,
  className,
  innerClassName,
  fade = true,
}: {
  transitionKey: string | number;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  fade?: boolean;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const measuredHeightRef = useRef<number | null>(null);
  const prevKeyRef = useRef<string | number>(transitionKey);
  const heightAnimRef = useRef<Animation | null>(null);
  const fadeAnimRef = useRef<Animation | null>(null);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return;

    const record = () => {
      measuredHeightRef.current = inner.getBoundingClientRect().height;
    };

    record();
    const observer = new ResizeObserver(record);
    observer.observe(inner);
    return () => {
      observer.disconnect();
      heightAnimRef.current?.cancel();
      fadeAnimRef.current?.cancel();
    };
  }, []);

  useLayoutEffect(() => {
    const prevKey = prevKeyRef.current;
    prevKeyRef.current = transitionKey;
    if (prevKey === transitionKey) return;

    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    // 取消上一次尚未完成的动画，取当前视觉高度作为连续起点（支持快速连续切换不跳帧）。
    const currentVisualHeight = heightAnimRef.current
      ? outer.getBoundingClientRect().height
      : measuredHeightRef.current;
    heightAnimRef.current?.cancel();
    heightAnimRef.current = null;
    fadeAnimRef.current?.cancel();
    fadeAnimRef.current = null;

    const nextHeight = inner.getBoundingClientRect().height;
    measuredHeightRef.current = nextHeight;

    if (prefersReducedMotion() || typeof outer.animate !== "function") return;

    if (
      currentVisualHeight !== null &&
      Math.abs(currentVisualHeight - nextHeight) >= 2 &&
      (currentVisualHeight > 0 || nextHeight > 0)
    ) {
      outer.style.overflow = "hidden";
      const anim = outer.animate(
        [{ height: `${currentVisualHeight}px` }, { height: `${nextHeight}px` }],
        {
          duration: HEIGHT_DURATION_MS,
          easing: HEIGHT_EASING,
        },
      );
      heightAnimRef.current = anim;
      // 取消未完成动画时 Web Animations API 会 reject finished Promise，主动吸收避免未处理拒绝。
      anim.finished?.catch(() => {});

      const cleanup = () => {
        if (heightAnimRef.current === anim) {
          heightAnimRef.current = null;
          outer.style.overflow = "";
        }
      };

      anim.addEventListener("finish", cleanup, { once: true });
      anim.addEventListener("cancel", cleanup, { once: true });
    }

    if (fade && typeof inner.animate === "function") {
      const fadeAnim = inner.animate([{ opacity: 0.72 }, { opacity: 1 }], {
        duration: FADE_DURATION_MS,
        easing: HEIGHT_EASING,
      });
      fadeAnimRef.current = fadeAnim;
      fadeAnim.finished?.catch(() => {});
      fadeAnim.addEventListener(
        "finish",
        () => {
          if (fadeAnimRef.current === fadeAnim) fadeAnimRef.current = null;
        },
        { once: true },
      );
    }
  }, [transitionKey, fade]);

  return (
    <div ref={outerRef} className={cn("min-w-0", className)}>
      <div ref={innerRef} className={cn("min-w-0", innerClassName)}>
        {children}
      </div>
    </div>
  );
}
