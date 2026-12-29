// @vitest-environment happy-dom

import { expect, it, vi } from "vitest";

import { guardLensTouchClick } from "./lens-gestures";

function pointer(target: EventTarget, type: string, x: number) {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, {
    pointerType: "touch",
    pointerId: 1,
    clientX: x,
    clientY: 10,
  });
  target.dispatchEvent(event);
}

it("拖动后只阻止兼容触屏默认动作，允许官方合成提交，卸载后释放监听", () => {
  const root = document.createElement("div");
  document.body.append(root);
  const submit = vi.fn();
  root.addEventListener("click", submit);
  const release = guardLensTouchClick(root);
  pointer(root, "pointerdown", 10);
  pointer(root, "pointermove", 40);
  pointer(root, "pointerup", 40);
  const end = new Event("touchend", { bubbles: true, cancelable: true });
  root.dispatchEvent(end);
  expect(end.defaultPrevented).toBe(true);
  root.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  expect(submit).toHaveBeenCalledOnce();
  release();
  const after = new Event("touchend", { bubbles: true, cancelable: true });
  root.dispatchEvent(after);
  expect(after.defaultPrevented).toBe(false);
  root.remove();
});

it("普通轻触和取消手势保留浏览器默认动作", () => {
  const root = document.createElement("div");
  document.body.append(root);
  const release = guardLensTouchClick(root);
  try {
    for (const type of ["pointerup", "pointercancel"]) {
      pointer(root, "pointerdown", 10);
      if (type === "pointercancel") pointer(root, "pointermove", 40);
      pointer(root, type, 10);
      const end = new Event("touchend", { bubbles: true, cancelable: true });
      root.dispatchEvent(end);
      expect(end.defaultPrevented).toBe(false);
    }
  } finally {
    release();
    root.remove();
  }
});
