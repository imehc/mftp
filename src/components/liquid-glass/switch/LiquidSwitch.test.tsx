// @vitest-environment happy-dom

import type { GlassViewSpec } from "@mftp/liquid-glass/controls/glass/runtime";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import LiquidSwitch from "./LiquidSwitch";

const renderer = vi.hoisted(() => ({
  spec: null as GlassViewSpec | null,
  invalidate: vi.fn(),
}));

vi.mock("@mftp/liquid-glass/controls/glass/useGlassCanvas", () => ({
  useGlassCanvas: (spec: GlassViewSpec) => {
    renderer.spec = spec;
    return {
      canvasRef: { current: null },
      failed: false,
      invalidate: renderer.invalidate,
    };
  },
}));

it("渲染器尚未绘制时保留静态开关，绘制完成下一帧才移交画布", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  let present: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    present = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <button data-state="checked">
          <LiquidSwitch
            interaction={{
              current: { position: null, pressed: false, invalidate: vi.fn() },
            }}
            subscribeInvalidate={() => () => {}}
          />
        </button>,
      ),
    );
    const marker = container.querySelector("[data-material-switch]")!;
    expect(marker.hasAttribute("data-ready")).toBe(false);
    expect(present).toBeUndefined();
    renderer.spec!.draw(
      {} as CanvasRenderingContext2D,
      {} as CanvasRenderingContext2D,
      { track: "#eee" } as never,
      "light",
      vi.fn(),
    );
    expect(marker.hasAttribute("data-ready")).toBe(false);
    await act(async () => present!(0));
    expect(marker.hasAttribute("data-ready")).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
