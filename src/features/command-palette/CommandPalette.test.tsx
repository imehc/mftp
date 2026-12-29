// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigateMock = vi.fn();

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => navigateMock,
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}));

const ensureLoadedMock = vi.fn().mockResolvedValue(undefined);

vi.mock("~/store/hosts", () => ({
  useHostsStore: Object.assign(
    (selector: (state: { hosts: never[] }) => unknown) =>
      selector({ hosts: [] }),
    {
      getState: () => ({ ensureLoaded: ensureLoadedMock }),
    },
  ),
}));

vi.mock("~/store/sessions", () => ({
  useSessionsStore: (
    selector: (state: { openSession: () => void }) => unknown,
  ) => selector({ openSession: vi.fn() }),
}));

import { useSettingsStore } from "~/store/settings";

import CommandPalette from "./CommandPalette";
import { useCommandPaletteStore } from "./store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("全局命令面板搜索与键盘导航", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    useSettingsStore.setState({
      ...useSettingsStore.getInitialState(),
      showGames: true,
      hiddenHomeCategories: [],
      homeEntryVisibility: {},
    });
    useCommandPaletteStore.setState({ open: true });
    navigateMock.mockReset();
    ensureLoadedMock.mockClear();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    document.body.innerHTML = "";
    useCommandPaletteStore.setState({ open: false });
  });

  function renderPalette() {
    return act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <CommandPalette />
        </I18nProvider>,
      );
    });
  }

  function setInputValue(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  it("支持使用中文与英文别名检索模块与小游戏", async () => {
    await renderPalette();
    const input = document.querySelector<HTMLInputElement>(
      'input[data-slot="input"]',
    );
    expect(input).not.toBeNull();

    await act(async () => {
      setInputValue(input!, "待办");
    });
    const todoOptions = [...document.querySelectorAll('[role="option"]')].map(
      (node) => node.textContent ?? "",
    );
    expect(todoOptions.some((text) => text.includes("待办事项"))).toBe(true);

    await act(async () => {
      setInputValue(input!, "poetry");
    });
    const poetryOptions = [...document.querySelectorAll('[role="option"]')].map(
      (node) => node.textContent ?? "",
    );
    expect(poetryOptions.some((text) => text.includes("古诗词"))).toBe(true);

    await act(async () => {
      setInputValue(input!, "五子棋");
    });
    const gameOptions = [...document.querySelectorAll('[role="option"]')].map(
      (node) => node.textContent ?? "",
    );
    expect(gameOptions.some((text) => text.includes("五子棋"))).toBe(true);
  });

  it.each([
    ["aurora", "aurora", "standard"],
    ["液态玻璃", "paper", "liquid"],
    ["frosted", "paper", "frosted"],
    ["材质：标准", "paper", "standard"],
  ])(
    "检索「%s」只修改对应的外观维度并归还输入焦点",
    async (keyword, colorTheme, material) => {
      const editor = document.createElement("input");
      editor.value = "123456";
      document.body.prepend(editor);
      editor.focus();
      editor.setSelectionRange(1, 4);
      useSettingsStore.setState({
        colorTheme: "paper",
        material: keyword === "材质：标准" ? "liquid" : "standard",
      });
      await renderPalette();
      const input = document.querySelector<HTMLInputElement>(
        'input[data-slot="input"]',
      )!;
      await act(async () => setInputValue(input, keyword));
      expect(document.querySelectorAll('[role="option"]')).toHaveLength(1);
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      });
      expect(useSettingsStore.getState()).toMatchObject({
        colorTheme,
        material,
      });
      expect(useCommandPaletteStore.getState().open).toBe(false);
      expect(navigateMock).not.toHaveBeenCalled();
      await act(async () => root.render(null));
      await vi.waitFor(() => expect(document.activeElement).toBe(editor));
      expect([editor.selectionStart, editor.selectionEnd]).toEqual([1, 4]);
    },
  );

  it("切换配色后不抢走退场期间已移到其他控件的焦点", async () => {
    const previous = document.createElement("button");
    const next = document.createElement("button");
    document.body.append(previous, next);
    previous.focus();
    await renderPalette();
    const input = document.querySelector<HTMLInputElement>(
      'input[data-slot="input"]',
    )!;
    await act(async () => setInputValue(input, "aurora"));
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[role="option"]')!.click(),
    );
    await act(async () => root.render(null));
    next.focus();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).toBe(next);
  });

  it("方向键切换高亮项时自动滚动到可视区域", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await renderPalette();
    const input = document.querySelector<HTMLInputElement>(
      'input[data-slot="input"]',
    );
    expect(input).not.toBeNull();

    await act(async () => {
      input!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      );
    });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("在功能入口中隐藏模块后同步从命令面板过滤", async () => {
    useSettingsStore.setState({
      hiddenHomeCategories: ["music"],
      homeEntryVisibility: { music: false, todo: false, gomoku: false },
    });
    await renderPalette();
    const input = document.querySelector<HTMLInputElement>(
      'input[data-slot="input"]',
    );
    expect(input).not.toBeNull();

    await act(async () => {
      setInputValue(input!, "音乐");
    });
    const musicOptions = [...document.querySelectorAll('[role="option"]')].map(
      (node) => node.textContent ?? "",
    );
    expect(musicOptions.some((text) => text.includes("音乐"))).toBe(false);

    await act(async () => {
      setInputValue(input!, "待办");
    });
    const todoOptions = [...document.querySelectorAll('[role="option"]')].map(
      (node) => node.textContent ?? "",
    );
    expect(todoOptions.some((text) => text.includes("待办事项"))).toBe(false);

    await act(async () => {
      setInputValue(input!, "五子棋");
    });
    const gameOptions = [...document.querySelectorAll('[role="option"]')].map(
      (node) => node.textContent ?? "",
    );
    expect(gameOptions.some((text) => text.includes("五子棋"))).toBe(false);
  });

  it("打开命令面板时不主动触发主机凭据加载，避免弹出系统钥匙串授权", async () => {
    await renderPalette();
    expect(ensureLoadedMock).not.toHaveBeenCalled();
  });
});
