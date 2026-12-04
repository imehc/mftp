import gsap from "gsap";
import { useLayoutEffect, useRef } from "react";

import { prefersReducedMotion } from "~/lib/motion";

/** 语义值立即更新，视觉值独立补间；回退或跳转不假装发生新的得分。 */
export function GameAnimatedNumber({
  value,
  sequence,
  instant = false,
  motion = "count",
}: {
  value: number;
  sequence: number;
  instant?: boolean;
  /** 滚动保留整数之间的位移，让加一分也能连续过渡。 */
  motion?: "count" | "roll";
}) {
  const node = useRef<HTMLSpanElement>(null);
  const nextNode = useRef<HTMLSpanElement>(null);
  const current = useRef({ value, sequence });
  useLayoutEffect(() => {
    const target = node.current;
    if (!target) return;
    const counter = current.current;
    const animate =
      !instant &&
      sequence > counter.sequence &&
      value !== counter.value &&
      !prefersReducedMotion() &&
      !document.hidden;
    counter.sequence = sequence;

    const paint = () => {
      if (motion === "count") {
        target.textContent = String(Math.round(counter.value));
        return;
      }
      const integer = Math.floor(counter.value);
      const offset = (counter.value - integer) * 100;
      target.textContent = String(integer);
      target.style.transform = `translateY(${-offset}%)`;
      if (nextNode.current) {
        nextNode.current.textContent = String(integer + 1);
        nextNode.current.style.transform = `translateY(${100 - offset}%)`;
      }
    };

    const settle = () => {
      gsap.killTweensOf(counter);
      counter.value = value;
      paint();
    };

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");

    const visibility = () => {
      if (document.hidden) settle();
    };

    if (animate) {
      paint();
      gsap.to(counter, {
        value,
        duration: 0.3,
        ease: "power2.out",
        overwrite: true,
        onUpdate: paint,
        onComplete: settle,
      });
    } else settle();
    media.addEventListener("change", settle);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      gsap.killTweensOf(counter);
      media.removeEventListener("change", settle);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [value, sequence, instant, motion]);
  return (
    <span className="inline-block tabular-nums">
      {motion === "roll" ? (
        <span
          aria-hidden="true"
          className="relative inline-block overflow-hidden align-bottom"
        >
          <span className="invisible">{value}</span>
          <span className="absolute inset-x-0 top-0" ref={node} />
          <span className="absolute inset-x-0 top-0" ref={nextNode} />
        </span>
      ) : (
        <span aria-hidden="true" ref={node}>
          {value}
        </span>
      )}
      <span className="sr-only">{value}</span>
    </span>
  );
}
