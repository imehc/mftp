// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import { MaterialLayer } from "./MaterialLayer";

const load = vi.hoisted(() => vi.fn());

vi.mock("@mftp/liquid-glass/glass-layer", () => {
  load();
  return {
    GlassLayer: ({
      backdrop,
      except,
      swell,
    }: {
      backdrop: string;
      except: string;
      swell?: boolean;
    }) => (
      <canvas
        data-backdrop={backdrop}
        data-except={except}
        data-swell={swell}
      />
    ),
  };
});

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useSettingsStore.getState().setMaterial("standard");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <button type="button">
          <MaterialLayer />
          测试
        </button>
        <input defaultValue="尚未保存" />
      </>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("标准和磨砂不载入引擎，液态只允许色带取样，退出后清理且保持输入与焦点", async () => {
  const input = container.querySelector("input")!;
  input.focus();
  input.value = "编辑到一半";
  input.setSelectionRange(1, 3);
  const setMaterial = useSettingsStore.getState().setMaterial;
  expect(container.querySelector("[data-material-backdrop]")).toBeNull();
  await act(async () => setMaterial("frosted"));
  expect(container.querySelector("[data-material-face]")).not.toBeNull();
  expect(load).not.toHaveBeenCalled();
  await act(async () => setMaterial("liquid"));
  await act(async () => vi.dynamicImportSettled());
  expect(load).toHaveBeenCalledOnce();
  const canvas = container.querySelector("canvas")!;
  const backdrop = canvas.closest(canvas.dataset.backdrop!)!;
  expect(backdrop.textContent).toBe("");
  expect(
    backdrop
      .querySelector("[data-material-band]")!
      .matches(canvas.dataset.except!),
  ).toBe(false);
  expect(input.matches(canvas.dataset.except!)).toBe(true);
  expect(
    container.querySelector("button")!.matches(canvas.dataset.except!),
  ).toBe(true);
  await act(async () => setMaterial("standard"));
  expect(
    container.querySelector(
      "canvas, [data-glass-host], [data-material-backdrop]",
    ),
  ).toBeNull();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("编辑到一半");
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);
});

it("导航清透选中态只读取独立装饰色场并在回切时恢复页面取样标记", async () => {
  await act(async () => {
    useSettingsStore.getState().setMaterial("liquid");
    root.render(
      <button type="button">
        <MaterialLayer variant="selection" interactive={false} />
        导航文字
      </button>,
    );
  });
  await act(async () => vi.dynamicImportSettled());
  const canvas = container.querySelector("canvas")!;
  const scene = document.querySelector("[data-material-scene]")!;
  expect(canvas.hasAttribute("data-backdrop")).toBe(false);
  expect(document.body.matches(canvas.dataset.except!)).toBe(false);
  expect(scene.matches(canvas.dataset.except!)).toBe(false);
  expect(scene.textContent).toBe("");
  expect(container.hasAttribute("data-glass-skip")).toBe(true);
  expect(container.matches(canvas.dataset.except!)).toBe(true);
  await act(async () => useSettingsStore.getState().setMaterial("standard"));
  expect(document.querySelector("[data-material-scene]")).toBeNull();
  expect(container.hasAttribute("data-glass-skip")).toBe(false);
});

it("输入玻璃挂载原输入组接收按压，材质切换保留输入与光标并清理宿主", async () => {
  await act(async () =>
    root.render(
      <div data-ui-control="input-group">
        <MaterialLayer variant="field" interactive={false} />
        <input defaultValue="尚未保存" />
      </div>,
    ),
  );
  const group = container.firstElementChild!;
  const input = group.querySelector("input")!;
  input.focus();
  input.setSelectionRange(1, 3);
  await act(async () => useSettingsStore.getState().setMaterial("liquid"));
  await act(async () => vi.dynamicImportSettled());
  const canvas = group.querySelector("canvas")!;
  expect(canvas.parentElement).toBe(group);
  expect(canvas.dataset.swell).toBe("false");
  expect(input.matches(canvas.dataset.except!)).toBe(true);
  expect(group.hasAttribute("data-material-field-host")).toBe(true);
  await act(async () => useSettingsStore.getState().setMaterial("standard"));
  expect(group.querySelector("canvas")).toBeNull();
  expect(group.hasAttribute("data-glass-host")).toBe(false);
  expect(group.hasAttribute("data-material-field-host")).toBe(false);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("尚未保存");
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);
});

it("管理面板按钮只取样自己的装饰底，正文和输入仍排除在画布外", async () => {
  await act(async () => {
    useSettingsStore.getState().setMaterial("liquid");
    root.render(
      <section data-material-panel="">
        <p>模型管理正文</p>
        <button type="button">
          <MaterialLayer variant="button" />
          下载模型
        </button>
        <input defaultValue="不可取样的输入" />
      </section>,
    );
  });
  await act(async () => vi.dynamicImportSettled());
  const canvas = container.querySelector("canvas")!;
  const backdrop = canvas.closest(canvas.dataset.backdrop!)!;
  expect(backdrop).toBe(
    container.querySelector("button > [data-material-backdrop]"),
  );
  expect(backdrop.textContent).toBe("");
  expect(backdrop.matches(canvas.dataset.except!)).toBe(false);
  for (const content of container.querySelectorAll(
    "section, p, button, input",
  )) {
    expect(content.matches(canvas.dataset.except!)).toBe(true);
  }
  expect(container.hasAttribute("data-glass-skip")).toBe(true);
});
