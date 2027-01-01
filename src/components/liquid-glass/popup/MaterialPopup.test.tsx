// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { useSettingsStore } from "~/store/settings";

import {
  MaterialPopupAnchor,
  MaterialPopupProvider,
  MaterialPopupSurface,
} from "./MaterialPopup";

vi.mock("~/lib/platform", () => ({ isDesktopPlatform: () => true }));
vi.mock("../MaterialEffects", () => ({
  useLiquidMaterialEffects: () => false,
}));
vi.mock("../surface/MaterialLayer", () => ({ MaterialLayer: () => null }));

let root: Root;
let host: HTMLDivElement;
let resize: ResizeObserverCallback;
let disconnect: ReturnType<typeof vi.fn>;
let previous: ReturnType<typeof useSettingsStore.getState>["material"];

function Popup() {
  return (
    <MaterialPopupProvider>
      <button
        data-test-anchor=""
        style={{ width: "184.75px", transform: "scale(1.1)" }}
      >
        <MaterialPopupAnchor />
        选择
      </button>
      <div data-test-panel="">
        <input defaultValue="保留的草稿" />
        <MaterialPopupSurface />
      </div>
    </MaterialPopupProvider>
  );
}

async function render(scoped = true) {
  await act(async () =>
    root.render(
      scoped ? (
        <LiquidPageScope>
          <Popup />
        </LiquidPageScope>
      ) : (
        <Popup />
      ),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resize = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  previous = useSettingsStore.getState().material;
  useSettingsStore.setState({ material: "liquid" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useSettingsStore.setState({ material: previous });
  vi.unstubAllGlobals();
});

it("菜单使用布局宽度，忽略触发器的玻璃缩放并响应真实布局变化", async () => {
  await render();
  const panel = host.querySelector<HTMLElement>("[data-test-panel]")!;
  const anchor = host.querySelector<HTMLElement>("[data-test-anchor]")!;
  expect(panel.style.getPropertyValue("--material-popup-anchor-width")).toBe(
    "184.75px",
  );
  anchor.style.width = "220.5px";
  await act(async () => resize([], {} as ResizeObserver));
  expect(panel.style.getPropertyValue("--material-popup-anchor-width")).toBe(
    "220.5px",
  );
});

it("退出液态清理测量与样式，材质往返保留字段节点和草稿", async () => {
  await render();
  const panel = host.querySelector<HTMLElement>("[data-test-panel]")!;
  const input = panel.querySelector("input")!;
  for (const material of ["standard", "frosted"] as const) {
    await act(async () => useSettingsStore.setState({ material }));
    expect(panel.style.getPropertyValue("--material-popup-anchor-width")).toBe(
      "",
    );
    expect(panel.querySelector("input")).toBe(input);
    expect(input.value).toBe("保留的草稿");
  }
  expect(disconnect).toHaveBeenCalled();
  await act(async () => useSettingsStore.setState({ material: "liquid" }));
  expect(panel.style.getPropertyValue("--material-popup-anchor-width")).toBe(
    "184.75px",
  );
});

it("未接入页面不发布新的宽度约束", async () => {
  await render(false);
  expect(
    host
      .querySelector<HTMLElement>("[data-test-panel]")!
      .style.getPropertyValue("--material-popup-anchor-width"),
  ).toBe("");
});
