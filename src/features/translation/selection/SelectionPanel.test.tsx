// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import QueryProvider from "~/app/QueryProvider";
import type { SelectionCandidate, TranslationSnapshot } from "~/bindings";
import * as ipc from "~/lib/ipc";
import { createAppQueryClient } from "~/lib/query-client";

import { SelectionPanel } from "./SelectionPanel";

const events = vi.hoisted(() => ({ onChange: () => {} }));
vi.mock("~/lib/events", () => ({
  SELECTION_CHANGED: "selection://changed",
  listenTranslationEvent: vi.fn(async (_name: string, callback: () => void) => {
    events.onChange = callback;
    return () => {};
  }),
}));
vi.mock("~/lib/ipc", () => ({
  selectionAction: vi.fn(),
  selectionCurrent: vi.fn(),
  translationSnapshot: vi.fn(),
  translationRun: vi.fn(),
  translationCancel: vi.fn(),
}));

const snapshot: TranslationSnapshot = {
  models: [
    {
      id: "test",
      name: "test",
      family: "",
      quantization: "",
      bytes: 1,
      license: "",
      sourceUrl: "",
      installed: true,
      downloadedBytes: 1,
      recommended: true,
    },
  ],
  selectedId: "test",
  task: null,
};
let root: Root;
let container: HTMLDivElement;
let candidate: SelectionCandidate | null;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  candidate = {
    id: "first",
    text: "hello",
    expanded: false,
    pinned: false,
    tooLong: false,
    waitingForRequestId: null,
    source: "mouse",
  };
  vi.mocked(ipc.selectionCurrent).mockImplementation(async () => candidate);
  vi.mocked(ipc.selectionAction).mockResolvedValue(undefined);
  vi.mocked(ipc.translationCancel).mockResolvedValue(undefined);
  vi.mocked(ipc.translationSnapshot).mockResolvedValue(snapshot);
  vi.mocked(ipc.translationRun).mockResolvedValue("你好");
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount() {
  const client = createAppQueryClient();
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <QueryProvider client={client}>
          <SelectionPanel />
        </QueryProvider>
      </I18nProvider>,
    ),
  );
  return client;
}

describe("划词结果浮窗", () => {
  it("标题栏按钮保持紧凑密度，避免触控热区挤掉标题", async () => {
    candidate = {
      id: "density",
      text: "hello",
      expanded: true,
      pinned: false,
      tooLong: false,
      waitingForRequestId: null,
      source: "mouse",
    };
    await mount();
    const header = container.querySelector("header")!;
    const buttons = Array.from(header.querySelectorAll("button"));
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons)
      expect(button.dataset.density).toBe("default");
  });

  it("仅显示图标时不启动引擎，展开只提交一次当前选区", async () => {
    await mount();
    expect(ipc.translationRun).not.toHaveBeenCalled();
    await act(async () => container.querySelector("button")?.click());
    expect(ipc.selectionAction).toHaveBeenCalledWith({
      kind: "expand",
      id: "first",
    });
    candidate = {
      id: "first",
      text: "hello",
      expanded: true,
      pinned: false,
      tooLong: false,
      waitingForRequestId: null,
      source: "mouse",
    };
    await act(async () => events.onChange());
    await vi.waitFor(() => expect(ipc.translationRun).toHaveBeenCalledTimes(1));
    expect(ipc.translationRun).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "hello",
        selectionId: "first",
        targetLanguage: "auto",
      }),
      expect.any(Function),
    );
    await act(async () => events.onChange());
    expect(ipc.translationRun).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("你好");
  });

  it("系统服务直接展开，关闭时取消原请求并丢弃迟到译文", async () => {
    candidate = {
      id: "service",
      text: "原文",
      expanded: true,
      pinned: false,
      tooLong: false,
      waitingForRequestId: null,
      source: "service",
    };
    let complete!: (result: string) => void;
    vi.mocked(ipc.translationRun).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await mount();
    await vi.waitFor(() => expect(ipc.translationRun).toHaveBeenCalledTimes(1));
    candidate = null;
    await act(async () => events.onChange());
    expect(ipc.translationCancel).toHaveBeenCalledTimes(1);
    await act(async () => complete("迟到的译文"));
    expect(container.textContent).toBe("");
  });

  it("切换目标语言时复制按钮留在原位，译文完成后恢复", async () => {
    candidate = {
      id: "menu",
      text: "hello",
      expanded: true,
      pinned: false,
      tooLong: false,
      waitingForRequestId: null,
      source: "mouse",
    };
    await mount();
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-haspopup="menu"]',
    )!;
    await vi.waitFor(() => expect(trigger.disabled).toBe(false));
    const copy = () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="复制"]');
    const copyButton = copy();
    expect(copyButton?.disabled).toBe(false);
    let finish!: (text: string) => void;
    vi.mocked(ipc.translationRun).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () =>
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      ),
    );
    expect(copy()).toBe(copyButton);
    expect(copyButton?.disabled).toBe(true);
    const options = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    );
    expect(options).toHaveLength(7);
    expect(
      options
        .find((item) => item.textContent === "自动")
        ?.getAttribute("aria-checked"),
    ).toBe("true");
    await act(async () =>
      options.find((item) => item.textContent === "日语")?.click(),
    );
    expect(ipc.translationRun).toHaveBeenCalledTimes(2);
    expect(ipc.translationRun).toHaveBeenLastCalledWith(
      expect.objectContaining({ targetLanguage: "ja", selectionId: "menu" }),
      expect.any(Function),
    );
    expect(trigger.textContent).toBe("日语");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(copy()).toBe(copyButton);
    expect(copyButton?.disabled).toBe(true);
    await act(async () => finish("こんにちは"));
    expect(copy()).toBe(copyButton);
    expect(copyButton?.disabled).toBe(false);
  });

  it("图钉切换当前译文的固定状态且不重新翻译", async () => {
    if (candidate) candidate = { ...candidate, expanded: true };
    await mount();
    const pin = container.querySelector<HTMLButtonElement>(
      'button[aria-label="固定显示"]',
    )!;
    expect(pin.getAttribute("aria-pressed")).toBe("false");

    await act(async () => pin.click());
    expect(ipc.selectionAction).toHaveBeenCalledWith({
      kind: "setPinned",
      id: "first",
      pinned: true,
    });
    if (candidate) candidate = { ...candidate, pinned: true };
    await act(async () => events.onChange());
    expect(pin.getAttribute("aria-pressed")).toBe("true");
    expect(pin.title).toBe("取消固定显示");
    expect(container.textContent).toContain("你好");

    await act(async () => pin.click());
    expect(ipc.selectionAction).toHaveBeenCalledWith({
      kind: "setPinned",
      id: "first",
      pinned: false,
    });
    if (candidate) candidate = { ...candidate, pinned: false };
    await act(async () => events.onChange());
    expect(pin.getAttribute("aria-pressed")).toBe("false");
    expect(ipc.translationRun).toHaveBeenCalledTimes(1);
  });

  it("固定的卡片换词后保留语言，等旧任务退出才开始翻译", async () => {
    if (candidate) candidate = { ...candidate, expanded: true, pinned: true };
    const client = await mount();
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-haspopup="menu"]',
    )!;
    await vi.waitFor(() => expect(trigger.disabled).toBe(false));

    let finishOld!: (text: string) => void;
    vi.mocked(ipc.translationRun).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    );
    await act(async () =>
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      ),
    );
    await act(async () =>
      Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
      )
        .find((item) => item.textContent === "日语")
        ?.click(),
    );
    const oldRequestId = vi.mocked(ipc.translationRun).mock.calls[1][0]
      .requestId;
    vi.mocked(ipc.translationSnapshot).mockResolvedValue({
      ...snapshot,
      task: {
        requestId: oldRequestId,
        modelId: "test",
        phase: "stopping",
        completedBytes: 0,
        totalBytes: 1,
      },
    });
    if (candidate) {
      candidate = {
        ...candidate,
        id: "replacement",
        text: "new words",
        waitingForRequestId: oldRequestId,
      };
    }
    await act(async () => events.onChange());
    expect(container.textContent).toContain("new words");
    expect(container.textContent).toContain("日语");
    expect(ipc.translationRun).toHaveBeenCalledTimes(2);

    vi.mocked(ipc.translationSnapshot).mockResolvedValue(snapshot);
    await act(async () => {
      finishOld("迟到的旧译文");
      await client.refetchQueries();
    });
    await vi.waitFor(() => expect(ipc.translationRun).toHaveBeenCalledTimes(3));
    expect(ipc.translationRun).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectionId: "replacement",
        text: "new words",
        targetLanguage: "ja",
      }),
      expect.any(Function),
    );
    expect(container.textContent).not.toContain("迟到的旧译文");
  });

  it("超长键盘选区只显示提示，不启动或重试翻译", async () => {
    candidate = {
      id: "oversized",
      text: "",
      expanded: true,
      pinned: false,
      tooLong: true,
      waitingForRequestId: null,
      source: "keyboard",
    };
    await mount();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "选中文字过长",
    );
    expect(container.querySelectorAll("button")).toHaveLength(1);
    expect(ipc.translationRun).not.toHaveBeenCalled();
  });

  it("普通选区可以直接把原文带到翻译页", async () => {
    candidate = {
      id: "selection",
      text: "hello",
      expanded: true,
      pinned: false,
      tooLong: false,
      waitingForRequestId: null,
      source: "mouse",
    };
    await mount();
    const open = container.querySelector<HTMLButtonElement>(
      'button[aria-label="在翻译页打开"]',
    );
    expect(open).not.toBeNull();
    await act(async () => open?.click());
    expect(ipc.selectionAction).toHaveBeenCalledWith({
      kind: "openTool",
      id: "selection",
    });
  });

  it("模型缺失时可以转入模型管理", async () => {
    candidate = {
      id: "service",
      text: "hello",
      expanded: true,
      pinned: false,
      tooLong: false,
      waitingForRequestId: null,
      source: "mouse",
    };
    vi.mocked(ipc.translationSnapshot).mockResolvedValue({
      ...snapshot,
      models: [],
    });
    await mount();
    await vi.waitFor(() => expect(container.textContent).toContain("去下载"));
    await act(async () =>
      Array.from(container.querySelectorAll("button"))
        .find((b) => b.textContent === "去下载")
        ?.click(),
    );
    expect(ipc.selectionAction).toHaveBeenCalledWith({
      kind: "model",
      id: "service",
    });
    expect(ipc.translationRun).not.toHaveBeenCalled();
  });
});
