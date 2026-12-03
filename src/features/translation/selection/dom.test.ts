// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";

import { selectedPageText } from "./dom";

afterEach(() => {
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
});
