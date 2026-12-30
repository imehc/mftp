// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import { ActivityMaterial } from "./ActivityMaterial";

const preload = vi.hoisted(() => vi.fn());

vi.mock("~/components/liquid-glass/preload", () => ({
  preloadLiquidMaterial: preload,
  warmLiquidMaterial: vi.fn(),
}));

let container: HTMLDivElement;
let root: Root;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

async function render(tab: string) {
  await act(async () =>
    root.render(
      <ActivityMaterial generation="center:desktop" scrollGeneration={tab}>
        <header data-slot="tool-page-header">活动</header>
        <div data-material-paint-region="">
          <div data-activity-scroller={tab}>
            <button key={tab}>
              <span hidden data-material-paint="popup" />
              {tab}
            </button>
          </div>
        </div>
      </ActivityMaterial>,
    ),
  );
}

async function frame() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback(0);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  frames = new Map();
  nextFrame = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(10, 10, 100, 30),
  );
  preload.mockReset().mockResolvedValue(true);
  useSettingsStore.setState({ material: "liquid" });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("页签重绑滚动节点时保持已展示正文，仅新控件等待真实绘制", async () => {
  await render("logs");
  const header = container.querySelector("header");
  const region = container.querySelector<HTMLElement>(
    "[data-material-paint-region]",
  )!;
  const boundary = container.firstElementChild!;
  expect(container.querySelector("main")?.inert).toBe(false);
  expect(region.inert).toBe(true);
  container.querySelector("button")!.setAttribute("data-glass-ready", "");
  await frame();
  expect(boundary.getAttribute("data-material-first-paint")).toBe("ready");
  await render("tasks");
  await frame();
  const control = container.querySelector("button")!;
  expect(container.querySelector("header")).toBe(header);
  expect(boundary.getAttribute("data-material-first-paint")).toBe("ready");
  expect(region.inert).toBe(false);
  expect(control.inert).toBe(true);
  expect(preload).toHaveBeenCalledOnce();
  control.setAttribute("data-glass-ready", "");
  await frame();
  expect(control.inert).toBe(false);
  expect(control.hasAttribute("data-material-paint-pending")).toBe(false);
});
