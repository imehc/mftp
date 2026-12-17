import { cn } from "cn";
import { AnimatePresence, m } from "motion/react";
import type { ReactNode } from "react";

import { COLLAPSE_TRANSITION } from "~/lib/motion";

/**
 * 通用平滑高度折叠/展开容器：
 * 适用于侧栏分组、业务折叠详情、表单校验与行内提示条，
 * 默认 `initial={false}` 避免首屏已展开内容重复播放入场动画。
 */
export function CollapsibleMotion({
  open,
  children,
  className,
  innerClassName,
  initial = false,
  id,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  initial?: boolean;
  id?: string;
}) {
  return (
    <AnimatePresence initial={initial}>
      {open ? (
        <m.div
          key="collapsible-content"
          id={id}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={COLLAPSE_TRANSITION}
          className={cn("overflow-hidden", className)}
        >
          <div className={innerClassName}>{children}</div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
