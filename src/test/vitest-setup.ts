import { MotionGlobalConfig } from "motion/react";

// happy-dom 的 Web Animations API 在 cancel() 时会无条件 reject 无人监听的 finished Promise；
// 在 Vitest 环境下跳过 WAAPI 过渡播放，保证单测行为稳定且无 spurious unhandledRejection。
if (import.meta.env.VITEST) {
  MotionGlobalConfig.skipAnimations = true;
}
