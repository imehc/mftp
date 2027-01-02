// @vitest-environment happy-dom

import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import type { TranslationModel, TranslationSnapshot } from "~/bindings";
import { MotionProvider } from "~/components/motion";
import { TooltipProvider } from "~/components/ui/tooltip";
import {
  translationHistory,
  translationHistoryClear,
  translationRun,
  translationSnapshot,
} from "~/lib/ipc";
import { isDesktopPlatform } from "~/lib/platform";
import { createAppQueryClient } from "~/lib/query-client";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import TranslationTool from "./TranslationTool";

vi.mock("~/lib/ipc", () => ({
  translationSnapshot: vi.fn(),
  translationHistory: vi.fn(),
  translationHistoryClear: vi.fn(),
  translationRun: vi.fn(),
}));
vi.mock("~/features/activity/ActivityEntry", () => ({ default: () => null }));
vi.mock("~/features/navigation/BackLink", () => ({ BackLink: "a" }));
vi.mock("./selection/integration", () => ({
  useTranslationSelection: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: "a",
}));
vi.mock(import("~/lib/platform"), async (original) => ({
  ...(await original()),
  isDesktopPlatform: vi.fn(() => true),
}));
vi.mock("~/lib/use-desktop-layout", () => ({
  useDesktopLayout: vi.fn(() => true),
}));
vi.mock(import("~/components/liquid-glass/preload"), async (original) => ({
  ...(await original()),
  preloadLiquidMaterial: async () => false,
  warmLiquidMaterial: vi.fn(),
  loadLiquidActions: async () => ({ default: () => <></> }),
  loadLiquidControl: async () => ({ default: () => <></> }),
  loadLiquidSurface: async () => ({ default: () => <></> }),
}));

const model: TranslationModel = {
  id: "test-model",
  name: "HY-MT2",
  family: "HY-MT2",
  tier: "balanced",
  quantization: "Q4_K_M",
  bytes: 100,
  downloadedBytes: 0,
  sourceUrl: "",
  license: null,
  installed: false,
  restriction: null,
  recommendation: null,
};
const empty: TranslationSnapshot = {
  models: [model],
  selectedId: "",
  task: null,
};
const client = createAppQueryClient();
let root: Root;
let host: HTMLDivElement;

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <TranslationTool modelManagerOpen={open} setModelManagerOpen={setOpen} />
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  vi.mocked(isDesktopPlatform).mockReturnValue(true);
  vi.mocked(useDesktopLayout).mockReturnValue(true);
  vi.mocked(translationSnapshot).mockResolvedValue(empty);
  vi.mocked(translationHistory).mockResolvedValue([]);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  client.clear();
  useSettingsStore.setState({ material: "standard" });
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function flush() {
  await act(async () => {
    await vi.dynamicImportSettled();
    await new Promise((resolve) => setTimeout(resolve, 15));
  });
}

async function render(material: "liquid" | "standard" | "frosted") {
  await act(async () => {
    useSettingsStore.setState({ material });
    root.render(
      <I18nProvider i18n={i18n}>
        <TooltipProvider>
          <QueryProvider client={client}>
            <MotionProvider>
              <Page />
            </MotionProvider>
          </QueryProvider>
        </TooltipProvider>
      </I18nProvider>,
    );
  });
  await flush();
}

function button(label: string) {
  return Array.from(document.querySelectorAll("button")).find(
    (node) =>
      node.getAttribute("aria-label") === label || node.textContent === label,
  );
}

function actions() {
  return Array.from(
    host.querySelectorAll("[data-slot=action-group] > :is(button,a)"),
    (node) => node.getAttribute("aria-label"),
  );
}

describe("翻译页材质隔离", () => {
  it("液态仅保留读屏标题，未下载模型时从底部打开管理面板", async () => {
    await render("liquid");
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelector("h1.sr-only")?.textContent).toBe("翻译");
    expect(host.querySelector("header")).toBeNull();
    expect(
      host.querySelectorAll("[data-window-toolbar] [role=combobox]"),
    ).toHaveLength(2);
    expect(actions()).toEqual(["翻译历史", "翻译设置"]);
    expect(button("未配置模型")).toBeUndefined();
    await act(async () => button("去下载")!.click());
    await flush();
    expect(document.querySelector("[data-slot=sheet-content]")).not.toBeNull();
    expect(button("下载")).toBeDefined();
  });

  it("已有安装但未选中时也保留管理入口", async () => {
    vi.mocked(translationSnapshot).mockResolvedValue({
      ...empty,
      models: [{ ...model, installed: true }],
    });
    await render("liquid");
    expect(actions()).toEqual(["翻译历史", "管理模型", "翻译设置"]);
  });

  it("模型读取失败时保留管理入口，避免误报未配置", async () => {
    vi.mocked(translationSnapshot).mockRejectedValue(new Error("unavailable"));
    await render("liquid");
    expect(client.getQueryState(["translation", "snapshot"])?.status).toBe(
      "error",
    );
    expect(button("管理模型")).toBeDefined();
    expect(button("去下载")).toBeUndefined();
  });

  it("液态将标题放在编辑面板外，字符数随各自文本更新并在切回时还原", async () => {
    vi.mocked(translationSnapshot).mockResolvedValue({
      ...empty,
      models: [{ ...model, installed: true }],
      selectedId: model.id,
    });
    vi.mocked(translationRun).mockResolvedValue("你好");
    await render("liquid");
    const input =
      host.querySelector<HTMLTextAreaElement>("#translation-input")!;
    const counts = () =>
      Array.from(
        host.querySelectorAll('[data-slot="surface-panel"] > span'),
        (node) => node.textContent,
      );
    expect(counts()).toEqual([]);
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(input, "hello");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("翻译")!.click());
    await flush();
    expect(counts()).toEqual(["5 个字符", "2 个字符"]);
    expect(host.querySelectorAll("[data-translation-pane] label")).toHaveLength(
      2,
    );
    expect(host.querySelector('[data-slot="surface-panel"] label')).toBeNull();
    await render("frosted");
    expect(counts()).toEqual([]);
    expect(host.textContent).toContain("5 个字符");
    expect(host.textContent).toContain("2 个字符");
    await render("liquid");
    expect(counts()).toEqual(["5 个字符", "2 个字符"]);
    await act(async () => button("清空")!.click());
    expect(counts()).toEqual([]);
  });

  it("材质往返保留输入节点、草稿和选区，标准与磨砂沿用原有标题和模型提示", async () => {
    await render("standard");
    const input =
      host.querySelector<HTMLTextAreaElement>("#translation-input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(input, "翻译草稿");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
      input.setSelectionRange(1, 3);
    });
    for (const material of ["frosted", "standard"] as const) {
      await render("liquid");
      expect(button("管理模型")).toBeUndefined();
      expect(input.closest("[inert]")).toBeNull();
      expect(host.querySelector("#translation-input")).toBe(input);
      await render(material);
      expect(host.querySelector("header h1")?.textContent).toBe("翻译");
      expect(
        host.querySelector("[data-window-toolbar],[data-translation-page]"),
      ).toBeNull();
      expect(button("管理模型")).toBeDefined();
      expect(button("未配置模型")).toBeDefined();
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe("翻译草稿");
      expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);
    }
  });

  it("历史面板不随工具栏材质布局重挂，搜索草稿选区和关闭焦点保留", async () => {
    await render("standard");
    await act(async () => button("翻译历史")!.click());
    await flush();
    const input = document.querySelector<HTMLInputElement>(
      '[data-slot="sheet-content"] input',
    )!;
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, "隔离搜索草稿");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    input.focus();
    input.setSelectionRange(1, 4);
    for (const material of ["frosted", "liquid", "standard"] as const) {
      await render(material);
      expect(document.querySelector('[data-slot="sheet-content"] input')).toBe(
        input,
      );
      expect(input.value).toBe("隔离搜索草稿");
      expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
      expect(document.activeElement).toBe(input);
    }
    await act(async () => button("关闭")!.click());
    await flush();
    expect(button("翻译历史")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button("翻译历史"));
  });

  it("移动平台维持独立标题与语言栏", async () => {
    vi.mocked(useDesktopLayout).mockReturnValue(false);
    vi.mocked(isDesktopPlatform).mockReturnValue(false);
    await render("liquid");
    expect(
      host.querySelector("[data-translation-page],[data-material-first-paint]"),
    ).toBeNull();
    expect(host.querySelector("header [role=combobox]")).toBeNull();
    expect(host.querySelectorAll("[role=combobox]")).toHaveLength(2);
    expect(button("管理模型")).toBeDefined();
  });

  it("历史清空是与关闭同尺寸的警示图标，空列表禁用且不执行删除", async () => {
    await render("liquid");
    await act(async () => button("翻译历史")!.click());
    await flush();
    const clear = button("清空历史")!;
    expect(clear.textContent).toBe("");
    expect(clear.title).toBe("");
    expect(clear.getAttribute("aria-label")).toBe("清空历史");
    expect(clear.querySelector("svg.lucide-trash-2")).not.toBeNull();
    expect(clear.dataset.variant).toBe("destructive");
    expect(clear.dataset.size).toBe(button("关闭")!.dataset.size);
    expect(clear.disabled).toBe(true);
    expect(translationHistoryClear).not.toHaveBeenCalled();
  });
});
