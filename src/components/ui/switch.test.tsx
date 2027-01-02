// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useSettingsStore } from "~/store/settings";

import { Switch } from "./switch";

vi.mock("~/components/liquid-glass/switch/MaterialSwitch", () => ({
  MaterialSwitch: () => null,
}));
vi.mock("~/components/liquid-glass/surface/MaterialLayer", () => ({
  MaterialLayer: () => null,
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useSettingsStore.getState().setMaterial("liquid");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function mount(props: React.ComponentProps<typeof Switch> = {}) {
  await act(async () =>
    root.render(
      <form>
        <Switch name="enabled" aria-label="启用" {...props} />
      </form>,
    ),
  );
  const control = host.querySelector("button")!;
  const captured = new Set<number>();
  Object.assign(control, {
    getBoundingClientRect: () => new DOMRect(0, 0, 46, 20),
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
  });
  return control;
}

async function pointer(
  control: HTMLButtonElement,
  type: string,
  x: number,
  time: number,
  pointerId = 1,
) {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: x,
    pointerId,
  });
  Object.defineProperty(event, "timeStamp", { value: time });
  await act(async () => {
    control.dispatchEvent(event);
  });
}

async function compatibilityClick(control: HTMLButtonElement) {
  await act(async () => {
    control.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    );
  });
}

it("双向拖动通过原节点各切换一次并同步表单，不被兼容点击再次反转", async () => {
  const change = vi.fn();
  const click = vi.fn();
  const control = await mount({ onCheckedChange: change, onClick: click });
  await pointer(control, "pointerdown", 13, 0);
  await pointer(control, "pointermove", 32, 200);
  expect(change).not.toHaveBeenCalled();
  await pointer(control, "pointerup", 32, 400);
  await compatibilityClick(control);
  expect(change).toHaveBeenCalledExactlyOnceWith(true);
  expect(click).toHaveBeenCalledOnce();
  expect(new FormData(host.querySelector("form")!).get("enabled")).toBe("on");
  await pointer(control, "pointerdown", 33, 500);
  await pointer(control, "pointermove", 12, 700);
  await pointer(control, "pointerup", 12, 900);
  await compatibilityClick(control);
  expect(change.mock.calls).toEqual([[true], [false]]);
  expect(new FormData(host.querySelector("form")!).get("enabled")).toBeNull();
  expect(control.hasPointerCapture(1)).toBe(false);
});

it("未过半慢拖不切换，快速甩动按官方速度规则切换", async () => {
  const change = vi.fn();
  const control = await mount({ onCheckedChange: change });
  await pointer(control, "pointerdown", 12, 0);
  await pointer(control, "pointermove", 16, 200);
  await pointer(control, "pointerup", 16, 400);
  await compatibilityClick(control);
  expect(change).not.toHaveBeenCalled();
  await pointer(control, "pointerdown", 12, 500);
  await pointer(control, "pointermove", 16, 510);
  await pointer(control, "pointerup", 16, 520);
  await compatibilityClick(control);
  expect(change).toHaveBeenCalledExactlyOnceWith(true);
});

it("取消、多指与材质切换都不会误提交，标准模式保留点击", async () => {
  const change = vi.fn();
  const control = await mount({ onCheckedChange: change });
  await pointer(control, "pointerdown", 12, 0);
  await pointer(control, "pointermove", 32, 200, 2);
  await pointer(control, "pointerup", 32, 400, 2);
  expect(control.hasPointerCapture(1)).toBe(true);
  await pointer(control, "pointermove", 32, 500);
  await pointer(control, "pointercancel", 32, 700);
  await compatibilityClick(control);
  expect(change).not.toHaveBeenCalled();
  await pointer(control, "pointerdown", 12, 800);
  await pointer(control, "pointermove", 32, 1000);
  await act(async () => useSettingsStore.getState().setMaterial("standard"));
  await pointer(control, "pointerup", 32, 1200);
  await compatibilityClick(control);
  expect(change).not.toHaveBeenCalled();
  await pointer(control, "pointerdown", 12, 1300);
  await pointer(control, "pointerup", 12, 1400);
  await compatibilityClick(control);
  expect(change).toHaveBeenCalledExactlyOnceWith(true);
  expect(control.hasPointerCapture(1)).toBe(false);
});

it("受控拒绝更新不改变状态，禁用和调用方阻止事件时不接管手势", async () => {
  const change = vi.fn();
  const control = await mount({ checked: false, onCheckedChange: change });
  await pointer(control, "pointerdown", 12, 0);
  await pointer(control, "pointermove", 32, 200);
  await pointer(control, "pointerup", 32, 400);
  await compatibilityClick(control);
  expect(change).toHaveBeenCalledExactlyOnceWith(true);
  expect(control.getAttribute("aria-checked")).toBe("false");
  await mount({ disabled: true, onCheckedChange: change });
  await pointer(control, "pointerdown", 12, 500);
  expect(control.hasPointerCapture(1)).toBe(false);
  await mount({
    onPointerDown: (event) => event.preventDefault(),
    onCheckedChange: change,
  });
  await pointer(control, "pointerdown", 12, 600);
  await pointer(control, "pointermove", 32, 800);
  await pointer(control, "pointerup", 32, 1000);
  expect(change).toHaveBeenCalledOnce();
});
