import { prefersReducedMotion } from "~/lib/motion";

/** 每个场景独立拥有动画；跳转、后台和减少动态效果统一完成或取消。 */
export function createSceneMotion(onUpdate?: () => void) {
  const animations = new Set<gsap.core.Animation>();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const finish = () => {
    for (const animation of [...animations]) animation.totalProgress(1).kill();
    animations.clear();
    onUpdate?.();
  };

  const changed = () => {
    if (document.hidden || motion.matches) finish();
  };

  document.addEventListener("visibilitychange", changed);
  motion.addEventListener("change", changed);
  return {
    allowed: () => !document.hidden && !prefersReducedMotion(),
    track<T extends gsap.core.Animation>(animation: T): T {
      animations.add(animation);
      const update = animation.eventCallback("onUpdate");
      const complete = animation.eventCallback("onComplete");
      const interrupt = animation.eventCallback("onInterrupt");
      if (onUpdate) {
        animation.eventCallback("onUpdate", () => {
          update?.();
          onUpdate();
        });
      }
      animation.eventCallback("onComplete", () => {
        animations.delete(animation);
        complete?.();
        onUpdate?.();
      });
      animation.eventCallback("onInterrupt", () => {
        animations.delete(animation);
        interrupt?.();
        onUpdate?.();
      });
      return animation;
    },
    finish,
    dispose() {
      for (const animation of animations) animation.kill();
      animations.clear();
      document.removeEventListener("visibilitychange", changed);
      motion.removeEventListener("change", changed);
    },
  };
}
