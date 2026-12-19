// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearRecentTriggerOrigin,
  consumeRecentTriggerOrigin,
  installTriggerOriginTracker,
  peekRecentTriggerOrigin,
  recordTriggerElement,
} from "./trigger-origin";

describe("全局弹窗触发源追踪", () => {
  afterEach(() => {
    clearRecentTriggerOrigin();
    vi.restoreAllMocks();
  });

  it("记录按钮矩形并在有效窗口内仅消费一次", () => {
    const button = document.createElement("button");
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(
      new DOMRect(120, 80, 96, 32),
    );

    recordTriggerElement(button);
    expect(peekRecentTriggerOrigin()).toEqual({
      left: 120,
      top: 80,
      width: 96,
      height: 32,
    });
    expect(consumeRecentTriggerOrigin()).toEqual({
      left: 120,
      top: 80,
      width: 96,
      height: 32,
    });
    expect(consumeRecentTriggerOrigin()).toBeNull();
  });

  it("超过有效时间窗口后自动过期", () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const button = document.createElement("button");
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(
      new DOMRect(10, 20, 40, 24),
    );

    recordTriggerElement(button);
    now = 1600;
    expect(consumeRecentTriggerOrigin()).toBeNull();
  });

  it("全局监听在主按钮点击交互控件时记录源点，修饰快捷键时清空", () => {
    const button = document.createElement("button");
    const label = document.createElement("span");
    button.append(label);
    document.body.append(button);
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(
      new DOMRect(200, 300, 88, 32),
    );

    const dispose = installTriggerOriginTracker();
    try {
      const down = new Event("pointerdown", { bubbles: true }) as PointerEvent;
      Object.defineProperty(down, "pointerType", { value: "mouse" });
      Object.defineProperty(down, "button", { value: 0 });
      label.dispatchEvent(down);

      expect(peekRecentTriggerOrigin()).toEqual({
        left: 200,
        top: 300,
        width: 88,
        height: 32,
      });

      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", metaKey: true }),
      );
      expect(peekRecentTriggerOrigin()).toBeNull();
    } finally {
      dispose();
      button.remove();
    }
  });
});
