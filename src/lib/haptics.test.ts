// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  mobile: true,
  reducedMotion: false,
}));

vi.mock("~/lib/platform", () => ({
  isMobilePlatform: () => state.mobile,
}));

vi.mock("~/lib/motion", () => ({
  prefersReducedMotion: () => state.reducedMotion,
}));

import { triggerHaptic } from "./haptics";

describe("移动端触觉反馈工具", () => {
  afterEach(() => {
    state.mobile = true;
    state.reducedMotion = false;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("桌面端不触发震动", () => {
    state.mobile = false;
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });

    triggerHaptic("light");

    expect(vibrate).not.toHaveBeenCalled();
  });

  it("减少动态效果开启时不触发震动", () => {
    state.reducedMotion = true;
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });

    triggerHaptic("success");

    expect(vibrate).not.toHaveBeenCalled();
  });

  it("移动端按语义模式触发克制反馈", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });

    triggerHaptic("selection");
    triggerHaptic("success");

    expect(vibrate).toHaveBeenNthCalledWith(1, 6);
    expect(vibrate).toHaveBeenNthCalledWith(2, [8, 40, 12]);
  });
});
