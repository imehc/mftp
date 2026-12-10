// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import { listenPageSelection, selectedPageText } from "./dom";

const cleanups: (() => void)[] = [];

function select(node: Node, start = 0, end = node.childNodes.length) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
}

function mouse(target: Element, type: string, options: MouseEventInit = {}) {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, ...options }));
}

afterEach(() => {
  cleanups.splice(0).forEach((dispose) => dispose());
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

describe("应用内划词", () => {
  it("只读取输入框选中部分", () => {
    const input = document.createElement("textarea");
    input.value = "only this word";
    document.body.append(input);
    input.focus();
    input.setSelectionRange(5, 9);
    expect(selectedPageText(input, "/tools/todo")).toBe("this");
    expect(selectedPageText(input, "/tools/vault")).toBe("");
    input.setAttribute("data-selection-private", "");
    expect(selectedPageText(input, "/tools/todo")).toBe("");
  });

  it("已显示的密码仍按敏感输入处理", () => {
    const field = document.createElement("input");
    field.autocomplete = "current-password";
    field.value = "private example";
    document.body.append(field);
    field.focus();
    field.select();
    expect(selectedPageText(field, "/settings")).toBe("");
  });

  it("读取普通段落，忽略折叠选区", () => {
    const p = document.createElement("p");
    p.textContent = "连接超时";
    document.body.append(p);
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection();
    selection?.addRange(range);
    expect(selectedPageText(p, "/")).toBe("连接超时");
    selection?.removeAllRanges();
    expect(selectedPageText(p, "/")).toBe("");
  });

  it.each([
    "",
    " \t\n",
    "\u200b\ufeff",
    "\ufffc",
    "🐱★！？",
    "\u0001\u0002",
    "a\0b",
  ])("无效内容 %j 不产生文字选区", (value) => {
    const input = document.createElement("textarea");
    input.value = value;
    document.body.append(input);
    input.focus();
    input.select();
    expect(selectedPageText(input, "/")).toBe("");
  });

  it.each(["hello", "连接超时", "こんにちは", "مرحبا", "123", "text 🐱\nnext"])(
    "保留有效文字 %j",
    (value) => {
      const p = document.createElement("p");
      p.textContent = value;
      document.body.append(p);
      select(p);
      expect(selectedPageText(p, "/")).toBe(value);
    },
  );

  it("纯图片不触发，跨节点混选保留实际文字", () => {
    const p = document.createElement("p");
    const start = document.createElement("span");
    start.textContent = "first ";
    const image = document.createElement("img");
    image.alt = "image description";
    const end = document.createElement("span");
    end.textContent = "second";
    p.append(start, image, end);
    document.body.append(p);
    select(p, 1, 2);
    expect(selectedPageText(p, "/")).toBe("");
    select(p);
    expect(selectedPageText(end, "/")).toBe("first second");
    expect(selectedPageText(image, "/")).toBe("");
  });

  it("不从无关控件读取残留选区", () => {
    const p = document.createElement("p");
    p.textContent = "selected text";
    const other = document.createElement("div");
    const button = document.createElement("button");
    button.textContent = "button";
    document.body.append(p, other, button);
    select(p);
    expect(selectedPageText(other, "/")).toBe("");
    expect(selectedPageText(button, "/")).toBe("");
  });

  it("选区跨过敏感节点时不取词", () => {
    const p = document.createElement("p");
    const secret = document.createElement("span");
    secret.dataset.selectionPrivate = "";
    secret.textContent = "private";
    p.append("public ", secret);
    document.body.append(p);
    select(p);
    expect(selectedPageText(p, "/")).toBe("");
  });

  it("只在配对的选区手势改变选区后提交文字", () => {
    const p = document.createElement("p");
    p.textContent = "first second";
    document.body.append(p);
    const offer = vi.fn();
    cleanups.push(listenPageSelection(offer));
    mouse(p, "mouseup", { clientX: 40 });
    expect(offer).not.toHaveBeenCalled();
    mouse(p, "mousedown");
    select(p.firstChild!, 0, 5);
    mouse(p, "mouseup", { clientX: 40 });
    expect(offer).toHaveBeenCalledExactlyOnceWith("first");

    mouse(p, "mousedown");
    mouse(p, "mouseup", { clientX: 40 });
    expect(offer).toHaveBeenCalledTimes(1);
    mouse(p, "mousedown");
    select(p.firstChild!, 6, 12);
    mouse(p, "mouseup", { detail: 2 });
    expect(offer).toHaveBeenLastCalledWith("second");
    expect(offer).toHaveBeenCalledTimes(2);
  });

  it("普通点击、对象拖动、窗口失焦与卸载均不提交选区", () => {
    const p = document.createElement("p");
    p.textContent = "text";
    const image = document.createElement("img");
    document.body.append(p, image);
    const offer = vi.fn();
    const dispose = listenPageSelection(offer);
    cleanups.push(dispose);
    mouse(p, "mousedown");
    select(p);
    mouse(p, "mouseup");
    mouse(image, "mousedown");
    mouse(p, "mouseup", { clientX: 40 });
    window.getSelection()?.removeAllRanges();
    mouse(p, "mousedown");
    p.dispatchEvent(new Event("dragstart", { bubbles: true }));
    select(p);
    mouse(p, "mouseup", { clientX: 40 });
    window.getSelection()?.removeAllRanges();
    mouse(p, "mousedown");
    window.dispatchEvent(new Event("blur"));
    select(p);
    mouse(p, "mouseup", { clientX: 40 });
    dispose();
    window.getSelection()?.removeAllRanges();
    mouse(p, "mousedown");
    select(p);
    mouse(p, "mouseup", { clientX: 40 });
    expect(offer).not.toHaveBeenCalled();
  });

  it("输入框新选区可以触发，同一区域的普通点击不重复提交", () => {
    const input = document.createElement("textarea");
    input.value = "first second";
    document.body.append(input);
    input.focus();
    input.setSelectionRange(0, 0);
    const offer = vi.fn();
    cleanups.push(listenPageSelection(offer));
    mouse(input, "mousedown");
    input.setSelectionRange(0, 5);
    mouse(input, "mouseup", { clientX: 40 });
    mouse(input, "mousedown");
    mouse(input, "mouseup", { detail: 2 });
    expect(offer).toHaveBeenCalledExactlyOnceWith("first");
  });
});
