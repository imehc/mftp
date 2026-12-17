import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { type ReactNode, useEffect } from "react";

import { installTriggerOriginTracker } from "~/lib/trigger-origin";

/**
 * 全局动效运行时根容器：
 * - 经 `<MotionConfig reducedMotion="user">` 统一响应系统“减弱动态效果”偏好；
 * - 经 `<LazyMotion features={domMax}>` 仅在主窗口按需启用布局与进退场能力；
 * - 挂载全局指针触发源追踪器，使正面弹窗自动从点击按钮方向展开。
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  useEffect(() => installTriggerOriginTracker(), []);

  return (
    <LazyMotion features={domMax}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
