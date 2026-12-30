// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SidebarDivider } from "./SidebarDivider";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function mount() {
  const change = vi.fn();

  function Harness() {
    const [collapsed, setCollapsed] = useState(false);
    return (
      <SidebarDivider
        collapsed={collapsed}
        label={collapsed ? "展开侧栏" : "收起侧栏"}
        onToggle={() => {
          change(!collapsed);
          setCollapsed(!collapsed);
        }}
      />
    );
  }

  await act(async () => root.render(<Harness />));
  const control = host.querySelector("button")!;
  const captured = new Set<number>();
  Object.assign(control, {
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
  });
  return { control, change };
}

async function pointer(
  control: HTMLButtonElement,
  type: string,
  x: number,
  y = 100,
  options: PointerEventInit = {},
) {
  await act(async () => {
    control.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
        clientX: x,
        clientY: y,
        ...options,
      }),
    );
  });
}

async function click(control: HTMLButtonElement, detail = 1) {
  await act(async () => {
    control.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail }),
    );
  });
}

it("普通点击容许轻微抖动，键盘与辅助技术仍可切换", async () => {
  const { control, change } = await mount();
  await pointer(control, "pointerdown", 200);
  await pointer(control, "pointerup", 202);
  await click(control);
  expect(change.mock.calls).toEqual([[true]]);
  await click(control, 0);
  expect(change.mock.calls).toEqual([[true], [false]]);
  expect(control.getAttribute("aria-expanded")).toBe("true");
});

it.each(["mouse", "touch", "pen"])(
  "%s 横向拉动在松手时按方向切换，兼容点击不会再次反转",
  async (pointerType) => {
    const { control, change } = await mount();
    const options = { pointerType };
    await pointer(control, "pointerdown", 200, 100, options);
    await pointer(control, "pointermove", 120, 102, options);
    expect(change).not.toHaveBeenCalled();
    expect(control.hasPointerCapture(1)).toBe(true);
    await pointer(control, "pointerup", 120, 102, options);
    await click(control);
    expect(change.mock.calls).toEqual([[true]]);
    expect(control.hasPointerCapture(1)).toBe(false);
    await pointer(control, "pointerdown", 56, 100, options);
    await pointer(control, "pointermove", 136, 101, options);
    await pointer(control, "pointerup", 136, 101, options);
    await click(control);
    expect(change.mock.calls).toEqual([[true], [false]]);
    expect(control.getAttribute("aria-expanded")).toBe("true");
  },
);

it("反方向、短距离、纵向拖动与拖回起点均不误切换", async () => {
  const { control, change } = await mount();
  for (const [x, y] of [
    [280, 100],
    [188, 100],
    [150, 240],
    [200, 100],
  ]) {
    await pointer(control, "pointerdown", 200);
    await pointer(control, "pointermove", 120);
    await pointer(control, "pointermove", x, y);
    await pointer(control, "pointerup", x, y);
    await click(control);
  }
  expect(change).not.toHaveBeenCalled();
});

it.each(["pointercancel", "lostpointercapture", "blur"])(
  "%s 取消手势并释放捕获，后续点击仍正常",
  async (type) => {
    const { control, change } = await mount();
    await pointer(control, "pointerdown", 200);
    await pointer(control, "pointermove", 120);
    if (type === "blur") {
      await act(async () => window.dispatchEvent(new Event("blur")));
    } else {
      await pointer(control, type, 120);
    }
    await pointer(control, "pointerup", 120);
    await click(control);
    expect(change).not.toHaveBeenCalled();
    expect(control.hasPointerCapture(1)).toBe(false);
    await pointer(control, "pointerdown", 200);
    await pointer(control, "pointerup", 200);
    await click(control);
    expect(change.mock.calls).toEqual([[true]]);
  },
);

it("忽略右键和额外指针，不丢失原始手势", async () => {
  const { control, change } = await mount();
  await pointer(control, "pointerdown", 200, 100, { button: 2 });
  expect(control.hasPointerCapture(1)).toBe(false);
  await pointer(control, "pointerdown", 200, 100, { isPrimary: false });
  expect(control.hasPointerCapture(1)).toBe(false);
  await pointer(control, "pointerdown", 200);
  await pointer(control, "pointerdown", 300, 100, { pointerId: 2 });
  await pointer(control, "pointermove", 120, 100, { pointerId: 2 });
  await pointer(control, "pointerup", 120, 100, { pointerId: 2 });
  expect(change).not.toHaveBeenCalled();
  expect(control.hasPointerCapture(1)).toBe(true);
  await pointer(control, "pointerup", 120);
  await click(control);
  expect(change.mock.calls).toEqual([[true]]);
});

it("拖动期间状态已被其他操作改变时丢弃旧手势", async () => {
  const { control, change } = await mount();
  await pointer(control, "pointerdown", 200);
  await pointer(control, "pointermove", 120);
  await click(control, 0);
  await pointer(control, "pointerup", 120);
  await click(control);
  expect(change.mock.calls).toEqual([[true]]);
});
