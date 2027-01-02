// @vitest-environment happy-dom

import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { StaticMaterialProvider } from "~/components/liquid-glass/MaterialEffects";
import { useSettingsStore } from "~/store/settings";

import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Input } from "./input";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useSettingsStore.getState().setMaterial("standard");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("材质切换不重挂原触发器、ref、输入及选区，辅助窗口不加载光学层", async () => {
  const trigger = createRef<HTMLButtonElement>();
  const input = createRef<HTMLInputElement>();
  const click = vi.fn();
  await act(async () =>
    root.render(
      <StaticMaterialProvider>
        <Popover>
          <PopoverTrigger asChild>
            <Button ref={trigger} onClick={click}>
              打开
            </Button>
          </PopoverTrigger>
          <PopoverContent onOpenAutoFocus={(event) => event.preventDefault()}>
            <Input ref={input} defaultValue="草稿" />
          </PopoverContent>
        </Popover>
      </StaticMaterialProvider>,
    ),
  );
  const original = trigger.current;
  await act(async () => trigger.current!.click());
  const field = input.current!;
  field.focus();
  field.value = "编辑未完成";
  field.setSelectionRange(1, 3);
  for (const material of ["liquid", "frosted", "standard"] as const) {
    await act(async () => useSettingsStore.getState().setMaterial(material));
    expect(trigger.current).toBe(original);
    expect(input.current).toBe(field);
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([1, 3]);
    expect(field.value).toBe("编辑未完成");
    expect(document.querySelector("canvas,[data-glass-popup]")).toBeNull();
  }
  expect(click).toHaveBeenCalledOnce();
  expect(document.querySelector("[data-material-backdrop]")).toBeNull();
});

it("菜单保留调用方取消选择与单次动作，标准模式不添加首位装饰节点", async () => {
  const select = vi.fn((event: Event) => event.preventDefault());
  await act(async () =>
    root.render(
      <StaticMaterialProvider>
        <DropdownMenu defaultOpen>
          <DropdownMenuTrigger>菜单</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={select}>保持打开</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </StaticMaterialProvider>,
    ),
  );
  const item = document.querySelector<HTMLElement>(
    "[data-slot=dropdown-menu-item]",
  )!;
  expect(
    document
      .querySelector("[data-slot=dropdown-menu-content]")!
      .querySelector("[data-material-popup-viewport]")?.firstElementChild,
  ).toBe(item);
  await act(async () => item.click());
  expect(select).toHaveBeenCalledOnce();
  expect(
    document
      .querySelector("[data-slot=dropdown-menu-content]")
      ?.getAttribute("data-state"),
  ).toBe("open");
});
