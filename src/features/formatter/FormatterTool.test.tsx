// @vitest-environment happy-dom

import {
  getSearchQuery,
  openSearchPanel,
  searchPanelOpen,
} from "@codemirror/search";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { EditorView } from "@uiw/react-codemirror";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MotionProvider } from "~/components/motion";
import { TooltipProvider } from "~/components/ui/tooltip";
import { isDesktopPlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import FormatterTool from "./FormatterTool";

vi.mock("~/features/activity/ActivityEntry", () => ({ default: () => null }));
vi.mock("~/features/navigation/BackLink", () => ({ BackLink: "a" }));
vi.mock("~/lib/platform", () => ({ isDesktopPlatform: vi.fn(() => true) }));
vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: vi.fn(() => true),
}));
vi.mock(import("~/components/liquid-glass/preload"), async (original) => ({
  ...(await original()),
  preloadLiquidMaterial: async () => false,
  warmLiquidMaterial: vi.fn(),
  loadLiquidControl: async () => ({ default: () => <></> }),
  loadLiquidSurface: async () => ({ default: () => <></> }),
  loadLiquidLens: async () => ({ default: () => <></> }),
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
  vi.mocked(isDesktopPlatform).mockReturnValue(true);
  vi.mocked(useDesktopLayout).mockReturnValue(true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useSettingsStore.setState({ material: "standard" });
  vi.unstubAllGlobals();
});

async function render(material: "standard" | "frosted" | "liquid") {
  await act(async () => {
    useSettingsStore.setState({ material });
    root.render(
      <I18nProvider i18n={i18n}>
        <TooltipProvider>
          <MotionProvider>
            <FormatterTool />
          </MotionProvider>
        </TooltipProvider>
      </I18nProvider>,
    );
  });
  return EditorView.findFromDOM(container.querySelector(".cm-editor")!)!;
}

function field(name: string) {
  return container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
}

async function fill(name: string, value: string) {
  await act(async () => {
    const input = field(name);
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(
  name: string,
  key: string,
  options: KeyboardEventInit = {},
) {
  await act(async () => {
    field(name).dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...options,
      }),
    );
  });
}

async function openSearch() {
  const view = await render("liquid");
  await act(async () => {
    view.dispatch({ changes: { from: 0, insert: '["foo","Foo","foo"]' } });
    openSearchPanel(view);
  });
  return view;
}

describe("格式化页的桌面液态材质", () => {
  it("仅液态有内容时显示面板统计，切回其他材质时统计和缩进仍在底栏", async () => {
    const view = await render("liquid");
    const stats = () => container.querySelector("[data-formatter-stats]");
    for (const selector of ["[data-window-toolbar]", "footer"]) {
      expect(
        container.querySelector(selector)?.closest("[data-material-panel]"),
      ).toBeNull();
    }
    expect(stats()).toBeNull();
    await act(async () => {
      view.dispatch({ changes: { from: 0, insert: '{"id":1}' } });
    });
    expect(stats()?.closest('[data-slot="surface-panel"]')).not.toBeNull();
    expect(stats()?.textContent).toContain("8 个字符");
    expect(container.querySelector("footer")?.textContent).not.toContain(
      "个字符",
    );
    for (const material of ["standard", "frosted"] as const) {
      await render(material);
      expect(stats()).toBeNull();
      expect(container.querySelector("footer")?.textContent).toContain(
        "8 个字符",
      );
    }
    const options =
      container.querySelectorAll<HTMLButtonElement>("footer button");
    await act(async () => options[1].click());
    await render("liquid");
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="格式化"]')!
        .click();
    });
    expect(view.state.doc.toString()).toBe('{\n    "id": 1\n}');
    expect(stats()?.textContent).toContain("3 行");
  });

  it("窄窗保留返回入口，移动平台保留标题栏和内置查找", async () => {
    vi.mocked(useDesktopLayout).mockReturnValue(false);
    await render("liquid");
    expect(container.querySelector("[data-window-toolbar] a")).not.toBeNull();
    expect(container.querySelector("h1.sr-only")).not.toBeNull();
    expect(container.querySelector("header")).toBeNull();
    vi.mocked(isDesktopPlatform).mockReturnValue(false);
    const view = await render("liquid");
    await act(async () => {
      openSearchPanel(view);
    });
    expect(container.querySelector("header h1")).not.toBeNull();
    expect(container.querySelector(".cm-search")).not.toBeNull();
    expect(
      container.querySelector("[data-formatter-page], [data-formatter-search]"),
    ).toBeNull();
  });

  it("材质往返切换保留编辑实例、选区、查询、替换文本和匹配选项", async () => {
    const view = await openSearch();
    await fill("search", "fo(o)");
    await fill("replace", "bar$1");
    const trigger = container.querySelector<HTMLButtonElement>(
      "[data-filter-trigger]",
    )!;
    await act(async () => trigger.click());
    const options = document.querySelectorAll<HTMLButtonElement>(
      '[data-search-filters] [role="checkbox"]',
    );
    expect(options).toHaveLength(3);
    await act(async () => {
      for (const box of options) box.click();
      view.dispatch({ selection: { anchor: 2, head: 5 } });
    });
    expect(trigger.textContent).toBe("3");
    await act(async () => trigger.click());
    expect(searchPanelOpen(view.state)).toBe(true);
    for (const material of ["frosted", "standard", "liquid"] as const) {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="格式化"]')
        ?.focus();
      const current = await render(material);
      expect(current === view).toBe(true);
      expect(view.state.doc.toString()).toBe('["foo","Foo","foo"]');
      expect(view.state.selection.main).toMatchObject({ from: 2, to: 5 });
      expect(getSearchQuery(view.state)).toMatchObject({
        search: "fo(o)",
        replace: "bar$1",
        regexp: true,
        caseSensitive: true,
        wholeWord: true,
      });
      expect(!!container.querySelector(".cm-search")).toBe(
        material !== "liquid",
      );
      expect(!!container.querySelector("header h1")).toBe(
        material !== "liquid",
      );
      expect(
        !!container.querySelector(
          "[data-formatter-search] [data-slot=search-input]",
        ),
      ).toBe(material === "liquid");
    }
    expect(field("replace").value).toBe("bar$1");
  });

  it("组合输入不跳转，回车前后查找和替换由编辑器执行，退出关闭面板", async () => {
    const view = await openSearch();
    await fill("search", "foo");
    await press("search", "Enter", { isComposing: true });
    expect(view.state.selection.main.empty).toBe(true);
    await press("search", "Enter");
    expect(view.state.selection.main.from).toBe(2);
    await press("search", "Enter", { shiftKey: true });
    expect(view.state.selection.main.from).toBe(14);
    await fill("replace", "bar");
    const replacement = field("replace");
    await press("replace", "Enter", { isComposing: true });
    expect(view.state.doc.toString()).toBe('["foo","Foo","foo"]');
    await press("replace", "Enter");
    expect(view.state.doc.toString()).toBe('["foo","Foo","bar"]');
    expect(field("replace")).toBe(replacement);
    await press("replace", "Escape");
    expect(searchPanelOpen(view.state)).toBe(false);
    expect(container.querySelector("[data-formatter-search]")).toBeNull();
  });
});
