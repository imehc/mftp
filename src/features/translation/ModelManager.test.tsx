// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import type { TranslationModel, TranslationSnapshot } from "~/bindings";
import { StaticMaterialProvider } from "~/components/liquid-glass/MaterialEffects";
import { TooltipProvider } from "~/components/ui/tooltip";
import { LiquidPageScope } from "~/components/workbench/LiquidPageScope";
import * as ipc from "~/lib/ipc";
import { createAppQueryClient } from "~/lib/query-client";
import { useSettingsStore } from "~/store/settings";

import { ModelManager } from "./ModelManager";
import { useTranslation } from "./use-translation";

vi.mock(import("~/lib/platform"), async (original) => ({
  ...(await original()),
  isDesktopPlatform: () => true,
}));

const event = vi.hoisted(() => ({ changed: () => {}, stop: vi.fn() }));
vi.mock("@tauri-apps/api/core", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/core")>()),
  isTauri: () => true,
}));
vi.mock("~/lib/events", () => ({
  TRANSLATION_MODELS_CHANGED: "translation://models",
  listenTranslationEvent: async (name: string, receive: () => void) => {
    if (name === "translation://models") event.changed = receive;
    return event.stop;
  },
}));
vi.mock("~/lib/ipc", () => ({
  translationSnapshot: vi.fn(),
  translationSelect: vi.fn(),
  translationDownload: vi.fn(),
  translationRemove: vi.fn(),
  translationCancel: vi.fn(),
}));

const first: TranslationModel = {
  id: "old",
  family: "HY-MT2",
  name: "HY-MT2 1.8B · Q4_K_M",
  tier: "balanced",
  quantization: "Q4_K_M",
  bytes: 100,
  downloadedBytes: 0,
  sourceUrl: "",
  license: "Apache-2.0",
  installed: true,
  restriction: null,
  recommendation: "balanced",
};
const second: TranslationModel = {
  ...first,
  id: "new",
  name: "HY-MT3 1.8B · Q4_K_M",
  family: "HY-MT3",
  recommendation: null,
};
let root: Root;
let host: HTMLDivElement;
let snapshot: TranslationSnapshot;

function Manager() {
  const controller = useTranslation();
  return <ModelManager open controller={controller} />;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.resetAllMocks();
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  snapshot = { models: [second, first], selectedId: first.id, task: null };
  vi.mocked(ipc.translationSnapshot).mockImplementation(async () => snapshot);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 15));
  });
}

async function mount(scoped = false) {
  const client = createAppQueryClient();
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <QueryProvider client={client}>
          <StaticMaterialProvider>
            <TooltipProvider>
              {scoped ? (
                <LiquidPageScope>
                  <Manager />
                </LiquidPageScope>
              ) : (
                <Manager />
              )}
            </TooltipProvider>
          </StaticMaterialProvider>
        </QueryProvider>
      </I18nProvider>,
    ),
  );
  await flush();
}

function button(label: string) {
  return Array.from(document.querySelectorAll("button")).find(
    (b) =>
      b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  )!;
}

it("区分推荐和当前模型，接收跨窗口切换通知后刷新选择", async () => {
  await mount();
  const current = () =>
    document.querySelector('[role="combobox"]')?.textContent;
  expect(current()).toContain("HY-MT2");
  await act(async () => button("使用").click());
  expect(ipc.translationSelect).toHaveBeenCalledWith(second.id);
  snapshot = { ...snapshot, selectedId: second.id };
  await act(async () => event.changed());
  await flush();
  expect(current()).toContain("HY-MT3");
  expect(document.body.textContent).toContain("推荐");
  expect(ipc.translationDownload).not.toHaveBeenCalled();
});

it("未安装时仅允许继续兼容模型，下载不触发切换", async () => {
  snapshot = {
    ...snapshot,
    selectedId: "",
    models: [
      {
        ...second,
        installed: false,
        restriction: "licenseReview",
        license: null,
      },
      { ...first, installed: false, downloadedBytes: 50 },
    ],
  };
  await mount();
  expect(
    document.querySelector('[role="combobox"]')?.hasAttribute("disabled"),
  ).toBe(true);
  expect(document.body.textContent).toContain("许可待确认");
  expect(button("下载").disabled).toBe(true);
  await act(async () => button("继续").click());
  expect(ipc.translationDownload).toHaveBeenCalledWith(
    first.id,
    expect.any(String),
  );
  expect(ipc.translationSelect).not.toHaveBeenCalled();
});

it("任务进行中禁止切换和移除，暂停只针对当前下载", async () => {
  snapshot = {
    ...snapshot,
    models: [{ ...second, installed: false }, first],
    task: {
      modelId: second.id,
      requestId: "active",
      phase: "downloading",
      totalBytes: 100,
      completedBytes: 23,
    },
  };
  await mount();
  expect(button("移除 " + first.name).disabled).toBe(true);
  expect(document.body.textContent).toContain("23%");
  await act(async () => button("暂停").click());
  expect(ipc.translationCancel).toHaveBeenCalledWith("active");
});

it("确认移除当前模型后交由后端选择回退模型", async () => {
  await mount();
  await act(async () => button("移除 " + first.name).click());
  expect(ipc.translationRemove).not.toHaveBeenCalled();
  await act(async () => button("移除").click());
  expect(ipc.translationRemove).toHaveBeenCalledWith(first.id);
  expect(ipc.translationSelect).not.toHaveBeenCalled();
});

it("已接入液态页的下载各状态保留同一紧凑按钮，标题关闭与刷新声明一致", async () => {
  const previous = useSettingsStore.getState().material;
  useSettingsStore.setState({ material: "liquid" });
  snapshot = { ...snapshot, models: [{ ...second, installed: false }, first] };
  try {
    await mount(true);
    expect(button("刷新").dataset.size).toBe("icon");
    expect(button("关闭").dataset.size).toBe("icon");
    expect(button("关闭").dataset.slot).toBe("sheet-close");
    expect(button("刷新").hasAttribute("title")).toBe(false);
    const download = button("下载");
    for (const phase of [
      "preparing",
      "downloading",
      "verifying",
      "stopping",
    ] as const) {
      snapshot = {
        ...snapshot,
        task: {
          modelId: second.id,
          requestId: "isolated",
          phase,
          completedBytes: 10,
          totalBytes: 100,
        },
      };
      await act(async () => event.changed());
      await flush();
      expect(download.isConnected).toBe(true);
      expect(download.dataset.size).toBe(
        phase === "downloading" ? "icon-sm" : "xs",
      );
      expect(download.getAttribute("aria-label")).toBeTruthy();
      expect(download.hasAttribute("title")).toBe(false);
      expect(download.disabled).toBe(phase !== "downloading");
    }
  } finally {
    await act(async () => useSettingsStore.setState({ material: previous }));
  }
});
