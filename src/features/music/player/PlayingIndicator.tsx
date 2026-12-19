import { gsap } from "gsap";
import { useEffect, useRef } from "react";

export default function PlayingIndicator() {
  const bars = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = bars.current;
    if (!element) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      Array.from(element.children).forEach((bar, index) => {
        gsap.to(bar, {
          scaleY: 0.3,
          duration: 0.32 + index * 0.1,
          delay: index * 0.08,
          repeat: -1,
          yoyo: true,
          ease: "sine.inOut",
        });
      });
    });
    return () => media.revert();
  }, []);

  return (
    <span
      ref={bars}
      aria-hidden
      className="flex size-3 shrink-0 items-end gap-px *:flex-1 *:origin-bottom *:rounded-full *:bg-current"
    >
      <span className="h-2/3" />
      <span className="h-full" />
      <span className="h-4/5" />
    </span>
  );
}
