// @vitest-environment happy-dom

import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { StaticMaterialProvider } from "~/components/liquid-glass/MaterialEffects";
import { MotionProvider } from "~/components/motion";
import { useSettingsStore } from "~/store/settings";

import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Switch } from "./switch";
import { Tabs, TabsList, TabsTrigger } from "./tabs";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

vi.mock("@mftp/liquid-glass/glass-layer", () => ({
  GlassLayer: () => <canvas />,
}));
vi.mock("@mftp/liquid-glass/glass-lens", () => ({
  GlassLens: () => <canvas data-test-lens="" />,
}));

let container: HTMLDivElement;
let root: Root;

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

it("辅助窗口在液态偏好下只绘制静态层，不挂载画布或页面取样标记", async () => {
  await act(async () =>
    root.render(
      <StaticMaterialProvider>
        <Button>辅助窗口</Button>
      </StaticMaterialProvider>,
    ),
  );
  await act(async () => useSettingsStore.getState().setMaterial("liquid"));
  await act(async () => vi.dynamicImportSettled());
  expect(container.querySelector("[data-material-face]")).not.toBeNull();
  expect(container.querySelector("canvas,[data-glass-host]")).toBeNull();
  expect(document.body.hasAttribute("data-glass-skip")).toBe(false);
});

it("材质切换保留原链接、ref、表单动作和正在输入的节点与选区", async () => {
  const input = createRef<HTMLInputElement>();
  const link = createRef<HTMLAnchorElement>();
  const submit = vi.fn((event: React.SyntheticEvent) => event.preventDefault());
  const click = vi.fn((event: React.MouseEvent) => event.preventDefault());
  await act(async () =>
    root.render(
      <form onSubmit={submit}>
        <Button asChild variant="outline">
          <a ref={link} href="/test" onClick={click}>
            查看
          </a>
        </Button>
        <Button type="submit">保存</Button>
        <Button disabled type="submit">
          不可用
        </Button>
        <Input ref={input} defaultValue="草稿" />
      </form>,
    ),
  );
  const originalInput = input.current!;
  const originalLink = link.current!;
  originalInput.focus();
  originalInput.value = "编辑到一半";
  originalInput.setSelectionRange(1, 3);
  for (const material of ["liquid", "frosted", "liquid", "standard"] as const) {
    await act(async () => useSettingsStore.getState().setMaterial(material));
    await act(async () => vi.dynamicImportSettled());
    expect(input.current).toBe(originalInput);
    expect(link.current).toBe(originalLink);
    expect(document.activeElement).toBe(originalInput);
    expect(originalInput.value).toBe("编辑到一半");
    expect([originalInput.selectionStart, originalInput.selectionEnd]).toEqual([
      1, 3,
    ]);
  }
  await act(async () => originalLink.click());
  expect(click).toHaveBeenCalledOnce();
  const buttons = container.querySelectorAll("button");
  await act(async () => buttons[0].click());
  await act(async () => buttons[1].click());
  expect(submit).toHaveBeenCalledOnce();
  expect(
    container.querySelector("canvas, [data-material-backdrop]"),
  ).toBeNull();
});

it("开关和三态选框保留非受控状态、表单值、禁用和单次回调", async () => {
  const switchChange = vi.fn();
  const checkChange = vi.fn();
  await act(async () =>
    root.render(
      <form>
        <Switch
          name="enabled"
          aria-label="启用"
          defaultChecked
          onCheckedChange={switchChange}
        />
        <Switch disabled aria-label="停用" onCheckedChange={switchChange} />
        <Checkbox
          name="selected"
          defaultChecked="indeterminate"
          aria-label="选择"
          onCheckedChange={checkChange}
        />
      </form>,
    ),
  );
  const controls = container.querySelectorAll<HTMLButtonElement>("button");
  await act(async () => useSettingsStore.getState().setMaterial("liquid"));
  await act(async () => vi.dynamicImportSettled());
  expect(controls[2].getAttribute("aria-checked")).toBe("mixed");
  await act(async () => controls[2].click());
  await act(async () => controls[1].click());
  expect(checkChange).toHaveBeenCalledExactlyOnceWith(true);
  expect(switchChange).not.toHaveBeenCalled();
  expect(new FormData(container.querySelector("form")!).get("enabled")).toBe(
    "on",
  );
  expect(new FormData(container.querySelector("form")!).get("selected")).toBe(
    "on",
  );
  await act(async () => controls[0].click());
  expect(switchChange).toHaveBeenCalledExactlyOnceWith(false);
  await act(async () => useSettingsStore.getState().setMaterial("standard"));
  expect(controls[0].getAttribute("aria-checked")).toBe("false");
  expect(controls[2].getAttribute("aria-checked")).toBe("true");
});

it("Tabs 和单选分段保留 Radix 状态，液态只挂一套透镜且退出清理隔离标记", async () => {
  const change = vi.fn();
  await act(async () =>
    root.render(
      <MotionProvider>
        <Tabs defaultValue="one" onValueChange={change}>
          <TabsList>
            <TabsTrigger value="one">一</TabsTrigger>
            <TabsTrigger value="two">二</TabsTrigger>
          </TabsList>
        </Tabs>
        <ToggleGroup type="single" defaultValue="one" variant="segmented">
          <ToggleGroupItem value="one">自动</ToggleGroupItem>
          <ToggleGroupItem value="two">手动</ToggleGroupItem>
        </ToggleGroup>
      </MotionProvider>,
    ),
  );
  await act(async () => useSettingsStore.getState().setMaterial("liquid"));
  await act(async () => vi.dynamicImportSettled());
  expect(container.querySelectorAll("[data-test-lens]")).toHaveLength(2);
  expect(container.hasAttribute("data-glass-skip")).toBe(true);
  const secondTab =
    container.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1];
  await act(async () =>
    secondTab.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    ),
  );
  expect(change).toHaveBeenCalledExactlyOnceWith("two");
  expect(secondTab.getAttribute("aria-selected")).toBe("true");
  const radios =
    container.querySelectorAll<HTMLButtonElement>('[role="radio"]');
  await act(async () => radios[1].click());
  expect(radios[1].getAttribute("aria-checked")).toBe("true");
  await act(async () => useSettingsStore.getState().setMaterial("standard"));
  expect(container.querySelector("canvas, [data-glass-highlight]")).toBeNull();
  expect(document.body.hasAttribute("data-glass-skip")).toBe(false);
  expect(secondTab.getAttribute("aria-selected")).toBe("true");
  expect(radios[1].getAttribute("aria-checked")).toBe("true");
});
