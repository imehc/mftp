// @vitest-environment happy-dom

import { act } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialPaintFallbackContext } from "~/components/liquid-glass/paint-fallback";
import { useSettingsStore } from "~/store/settings";

import { LiquidPageScope } from "./LiquidPageScope";
import { MaterialPortalBoundary } from "./MaterialPortalBoundary";

const preload = vi.hoisted(() => vi.fn());
vi.mock("~/components/liquid-glass/preload", () => ({
  preloadLiquidMaterial: preload,
  warmLiquidMaterial: vi.fn(),
}));
vi.mock("~/lib/platform", () => ({ isDesktopPlatform: () => true }));

let root: Root;
let host: HTMLDivElement;
let portal: HTMLDivElement;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let previous: ReturnType<typeof useSettingsStore.getState>["material"];

function Content() {
  const liquid = useLiquidMaterialEffects();
  return (
    <section data-material-portal-region="" tabIndex={-1}>
      {liquid ? (
        <div data-material-paint="dialog" data-test-panel="">
          <div data-glass-host="" />
        </div>
      ) : null}
      <input defaultValue="隔离草稿" />
      <button>
        {liquid ? <span hidden data-material-paint="popup" /> : null}关闭
      </button>
    </section>
  );
}

async function render(scoped = true) {
  const contents = createPortal(
    <MaterialPortalBoundary>
      <Content />
    </MaterialPortalBoundary>,
    portal,
  );
  await act(async () =>
    root.render(
      scoped ? <LiquidPageScope>{contents}</LiquidPageScope> : contents,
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

const status = () =>
  portal.querySelector<HTMLElement>("[data-material-first-paint]")?.dataset
    .materialFirstPaint;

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
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(10, 10, 100, 30),
  );
  preload.mockReset().mockResolvedValue(true);
  previous = useSettingsStore.getState().material;
  useSettingsStore.setState({ material: "liquid" });
  host = document.createElement("div");
  portal = document.createElement("div");
  document.body.append(host, portal);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  portal.remove();
  useSettingsStore.setState({ material: previous });
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("Portal 独立等待面板和控件实际绘制，模块装载完成不提前展示", async () => {
  await render();
  await frame();
  expect(status()).toBe("pending");
  const region = portal.querySelector<HTMLElement>("section")!;
  expect(region.inert).toBe(true);
  portal
    .querySelector("[data-glass-host]")!
    .setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("pending");
  portal.querySelector("button")!.setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("ready");
  expect(region.inert).toBe(false);
  expect(document.activeElement).toBe(portal.querySelector("input"));
});

it("Portal 超时稳定降级，迟到就绪不接管；输入草稿选区和节点不变", async () => {
  await render();
  const input = portal.querySelector("input")!;
  input.value = "未保存的编辑";
  input.setSelectionRange(1, 4);
  const late = portal.querySelector("[data-glass-host]")!;
  await act(async () => vi.advanceTimersByTimeAsync(4000));
  expect(status()).toBe("fallback");
  late.setAttribute("data-glass-ready", "");
  await frame();
  expect(status()).toBe("fallback");
  expect(portal.querySelector("[data-material-paint]")).toBeNull();
  expect(portal.querySelector("input")).toBe(input);
  expect(input.value).toBe("未保存的编辑");
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
});

it("标准磨砂和未接入页面不等待，已接入材质往返保持输入节点", async () => {
  await render(false);
  await frame();
  expect(preload).not.toHaveBeenCalled();
  expect(status()).toBeUndefined();
  useSettingsStore.setState({ material: "standard" });
  await render();
  const input = portal.querySelector("input")!;
  for (const material of ["frosted", "liquid", "standard"] as const) {
    await act(async () => useSettingsStore.setState({ material }));
    expect(portal.querySelector("input")).toBe(input);
    expect(status()).toBe(material === "liquid" ? "pending" : undefined);
  }
});

it("页面已经降级时 Portal 不重新启用材质或接受迟到预载", async () => {
  await act(async () =>
    root.render(
      <LiquidPageScope>
        <MaterialPaintFallbackContext value={true}>
          {createPortal(
            <MaterialPortalBoundary>
              <Content />
            </MaterialPortalBoundary>,
            portal,
          )}
        </MaterialPaintFallbackContext>
      </LiquidPageScope>,
    ),
  );
  await frame();
  expect(preload).not.toHaveBeenCalled();
  expect(portal.querySelector("[data-material-paint]")).toBeNull();
  expect(portal.querySelector("input")).not.toBeNull();
});
