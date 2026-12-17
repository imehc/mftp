import { cn } from "cn";
import { AnimatePresence, m } from "motion/react";
import type { ReactNode } from "react";

import {
  SURFACE_ENTER_TRANSITION,
  SURFACE_EXIT_TRANSITION,
} from "~/lib/motion";

/**
 * 通用轻量浮层/内容进退场容器：
 * 用于浮层显隐与面板内容切换，仅使用 opacity 与 translateY，保持合成器线程流畅。
 */
export function FadePresence({
  present,
  children,
  className,
  offsetY = 6,
  initial = true,
}: {
  present: boolean;
  children: ReactNode;
  className?: string;
  offsetY?: number;
  initial?: boolean;
}) {
  return (
    <AnimatePresence initial={initial}>
      {present ? (
        <m.div
          key="fade-presence"
          initial={{ opacity: 0, y: offsetY }}
          animate={{
            opacity: 1,
            y: 0,
            transition: SURFACE_ENTER_TRANSITION,
          }}
          exit={{
            opacity: 0,
            y: offsetY,
            transition: SURFACE_EXIT_TRANSITION,
          }}
          className={cn(className)}
        >
          {children}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
