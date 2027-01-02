// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { isDesktopPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";

vi.mock("~/lib/platform", () => ({ isDesktopPlatform: vi.fn(() => true) }));

let host: HTMLDivElement;
let root: Root;
let previous: ReturnType<typeof useSettingsStore.getState>["material"];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: false,
  } as MediaQueryList);
  vi.mocked(isDesktopPlatform).mockReturnValue(true);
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(
  scoped: boolean,
  essential: boolean,
  open?: boolean,
  onOpenChange?: (open: boolean) => void,
) {
  const tip = (
    <TooltipProvider skipDelayDuration={0}>
      <Tooltip
        liquidMode={essential ? "essential" : "off"}
        open={open}
        onOpenChange={onOpenChange}
      >
        <TooltipTrigger aria-label="阅读设置">图标</TooltipTrigger>
        <TooltipContent>阅读设置</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
  await act(async () =>
    root.render(scoped ? <LiquidPageScope>{tip}</LiquidPageScope> : tip),
  );
}

function content() {
  return document.querySelector('[data-slot="tooltip-content"]');
}

it("已接入的必要图标首次悬停等待 500ms，键盘可打开并以 Esc 关闭", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await render(true, true);
  const trigger = host.querySelector("button")!;
  await act(async () =>
    trigger.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
    ),
  );
  await act(async () => vi.advanceTimersByTime(499));
  expect(content()).toBeNull();
  await act(async () => vi.advanceTimersByTime(1));
  expect(content()).not.toBeNull();
  await act(async () =>
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  expect(content()).toBeNull();
  await act(async () => trigger.focus());
  expect(content()).not.toBeNull();
  await act(async () =>
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  expect(content()).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(trigger.getAttribute("aria-label")).toBe("阅读设置");
});

it("默认关闭且未接入页面不能显式放开，其他材质保持原有提示", async () => {
  for (const [scoped, essential] of [
    [true, false],
    [false, true],
  ]) {
    await render(scoped, essential);
    await act(async () => host.querySelector("button")!.focus());
    expect(content()).toBeNull();
  }
  await act(async () => useSettingsStore.setState({ material: "standard" }));
  await render(false, false);
  await act(async () => {
    host.querySelector("button")!.blur();
    host.querySelector("button")!.focus();
  });
  expect(content()).not.toBeNull();
});

it("材质和显式开关往返不切换控制模式，也不恢复残留提示", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await render(true, true);
  await act(async () => host.querySelector("button")!.focus());
  expect(content()).not.toBeNull();
  await render(true, false, false);
  expect(content()).toBeNull();
  await render(true, true);
  expect(content()).toBeNull();
  for (const material of ["standard", "frosted", "liquid"] as const) {
    await act(async () => useSettingsStore.setState({ material }));
    expect(content()).toBeNull();
  }
  await act(async () => {
    host.querySelector("button")!.blur();
    host.querySelector("button")!.focus();
  });
  expect(content()).not.toBeNull();
  expect(warn.mock.calls.flat().join(" ")).not.toMatch(/controlled/);
});

it("保留标准材质的受控开关及变更回调", async () => {
  const onOpenChange = vi.fn();
  useSettingsStore.setState({ material: "standard" });
  await render(true, true, false, onOpenChange);
  await act(async () => host.querySelector("button")!.focus());
  expect(content()).toBeNull();
  expect(onOpenChange).toHaveBeenLastCalledWith(true);
  await render(true, true, true, onOpenChange);
  expect(content()).not.toBeNull();
  await act(async () =>
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  expect(onOpenChange).toHaveBeenLastCalledWith(false);
  await render(true, true, false, onOpenChange);
  expect(content()).toBeNull();
});
