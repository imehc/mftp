// @vitest-environment happy-dom
import gsap from "gsap";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createSceneMotion } from "./scene-motion";

let motion: ReturnType<typeof createSceneMotion>;
let media: MediaQueryList;

beforeEach(() => {
  gsap.ticker.sleep();
  vi.spyOn(gsap.ticker, "wake").mockImplementation(() => {});
  media = window.matchMedia("(prefers-reduced-motion: reduce)");
  vi.spyOn(window, "matchMedia").mockReturnValue(media);
  motion = createSceneMotion();
});

afterEach(() => {
  motion.dispose();
  gsap.globalTimeline.clear();
  vi.restoreAllMocks();
});

it("切到后台完成场景动画和销毁回调，不留半途局面", () => {
  const piece = { scale: 1 };
  const destroyed = vi.fn();
  motion.track(
    gsap.to(piece, { scale: 0, duration: 0.2, onComplete: destroyed }),
  );
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(piece.scale).toBe(0);
  expect(destroyed).toHaveBeenCalledTimes(1);
  expect(motion.allowed()).toBe(false);
  expect(gsap.globalTimeline.getChildren()).toHaveLength(0);
});

it("动画过程中开启减少动态效果立即对齐终点", () => {
  const piece = { x: 0 };
  motion.track(gsap.to(piece, { x: 40, duration: 0.2 }));
  Object.defineProperty(media, "matches", { configurable: true, value: true });
  media.dispatchEvent(new Event("change"));
  expect(piece.x).toBe(40);
  expect(motion.allowed()).toBe(false);
  expect(gsap.globalTimeline.getChildren()).toHaveLength(0);
});

it("被替换的动画不再参与收尾，退出场景释放剩余动画", () => {
  const piece = { x: 0 };
  const interrupted = vi.fn();
  const first = motion.track(
    gsap.to(piece, { x: 40, duration: 0.2, onInterrupt: interrupted }),
  );
  first.kill();
  motion.finish();
  expect(interrupted).toHaveBeenCalledTimes(1);
  expect(piece.x).toBe(0);
  motion.track(gsap.to(piece, { x: 20, duration: 0.2 }));
  motion.dispose();
  expect(gsap.globalTimeline.getChildren()).toHaveLength(0);
});
