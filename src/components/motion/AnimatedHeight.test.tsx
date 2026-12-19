// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const motionState = vi.hoisted(() => ({ reduced: false }));

vi.mock("~/lib/motion", () => ({
  prefersReducedMotion: () => motionState.reduced,
}));

import { AnimatedHeight } from "./AnimatedHeight";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  motionState.reduced = false;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AnimatedHeight 平滑高度过渡容器", () => {
  it("切换 transitionKey 且高度变化时触发平滑高度与淡入动画", async () => {
    const animateCalls: unknown[][] = [];
    const mockAnim = {
      cancel: vi.fn(),
      addEventListener: vi.fn(),
    };
    HTMLElement.prototype.animate = vi.fn((...args: unknown[]) => {
      animateCalls.push(args);
      return mockAnim as unknown as Animation;
    }) as unknown as typeof HTMLElement.prototype.animate;

    let currentHeight = 240;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, 320, currentHeight),
    );

    await act(async () => {
      root.render(
        <AnimatedHeight transitionKey="tab-a">
          <div>Tab A</div>
        </AnimatedHeight>,
      );
    });
    expect(animateCalls).toHaveLength(0);

    currentHeight = 120;
    await act(async () => {
      root.render(
        <AnimatedHeight transitionKey="tab-b">
          <div>Tab B</div>
        </AnimatedHeight>,
      );
    });

    expect(animateCalls.length).toBeGreaterThanOrEqual(1);
    expect(animateCalls[0][0]).toEqual([
      { height: "240px" },
      { height: "120px" },
    ]);
  });

  it("启用减少动态效果时跳过动画", async () => {
    motionState.reduced = true;
    const animateSpy = vi.fn();
    HTMLElement.prototype.animate =
      animateSpy as unknown as typeof HTMLElement.prototype.animate;

    let currentHeight = 240;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, 320, currentHeight),
    );

    await act(async () => {
      root.render(
        <AnimatedHeight transitionKey="tab-a">
          <div>Tab A</div>
        </AnimatedHeight>,
      );
    });

    currentHeight = 120;
    await act(async () => {
      root.render(
        <AnimatedHeight transitionKey="tab-b">
          <div>Tab B</div>
        </AnimatedHeight>,
      );
    });

    expect(animateSpy).not.toHaveBeenCalled();
  });
});
