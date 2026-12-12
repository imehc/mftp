// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { PhysicalPosition } from "@tauri-apps/api/dpi";
import type { EventCallback } from "@tauri-apps/api/event";
import type { DragDropEvent } from "@tauri-apps/api/webview";
import { act, createRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";

import { CompressDropzone } from "./CompressDropzone";

const {
  onDragDropEvent,
  readFileNative,
  pickFileNative,
  isTauriRuntime,
  isMobilePlatform,
  toastError,
} = vi.hoisted(() => ({
  onDragDropEvent: vi.fn(),
  readFileNative: vi.fn(),
  pickFileNative: vi.fn(),
  isTauriRuntime: vi.fn(),
  isMobilePlatform: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({ onDragDropEvent }),
}));
vi.mock("~/lib/files", () => ({
  readFileNative,
  pickFileNative,
  isTauriRuntime,
}));
vi.mock("~/lib/platform", () => ({ isMobilePlatform }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let hitTest: MockInstance<Document["elementFromPoint"]>;
const listeners: EventCallback<DragDropEvent>[] = [];
const unlisten = vi.fn();
const position = new PhysicalPosition(120, 160);

function zone(onFile = vi.fn(), disabled = false, preview = false) {
  return (
    <CompressDropzone
      inputRef={createRef<HTMLInputElement>()}
      accept=".png"
      onFile={onFile}
      disabled={disabled}
      nativeFilter={{ filterName: "图片", extensions: ["png"] }}
      preview={preview ? <span>已有文件</span> : undefined}
      icon={null}
      title="选择一张图片"
      description="PNG"
    />
  );
}

async function render(content: ReactNode) {
  await act(async () =>
    root.render(<I18nProvider i18n={i18n}>{content}</I18nProvider>),
  );
  hitTest.mockReturnValue(host.querySelector("button"));
}

async function emit(payload: DragDropEvent) {
  await act(async () => {
    for (const listener of listeners)
      listener({ event: "drag", id: 0, payload });
  });
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function dropEvent(file: File) {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file);
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  return event;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("devicePixelRatio", 2);
  i18n.load("zh-CN", {});
  i18n.activate("zh-CN");
  isTauriRuntime.mockReturnValue(true);
  isMobilePlatform.mockReturnValue(false);
  pickFileNative.mockResolvedValue(null);
  readFileNative.mockResolvedValue(
    new File(["png"], "paint.png", { type: "image/png" }),
  );
  listeners.length = 0;
  onDragDropEvent.mockImplementation(
    async (listener: EventCallback<DragDropEvent>) => {
      listeners.push(listener);
      return unlisten;
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  hitTest = vi.spyOn(document, "elementFromPoint");
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("桌面原生拖放按缩放后的命中位置高亮并读取首个文件", async () => {
  const onFile = vi.fn();
  await render(zone(onFile));
  expect(host.textContent).toContain("拖放文件到此处或选择文件");
  await emit({ type: "enter", paths: ["/media/paint.png"], position });
  expect(hitTest).toHaveBeenCalledWith(60, 80);
  expect(
    host.querySelector("section")?.classList.contains("border-primary"),
  ).toBe(true);
  await emit({ type: "leave" });
  expect(
    host.querySelector("section")?.classList.contains("border-primary"),
  ).toBe(false);
  await emit({
    type: "drop",
    paths: ["/media/paint.png", "/media/second.png"],
    position,
  });
  expect(readFileNative).toHaveBeenCalledExactlyOnceWith("/media/paint.png");
  expect(onFile).toHaveBeenCalledExactlyOnceWith(
    await readFileNative.mock.results[0].value,
  );
  expect(
    host.querySelector("section")?.classList.contains("border-primary"),
  ).toBe(false);
});

it("隐藏模式、区域外和浮层遮挡处不接收原生文件", async () => {
  const hiddenFile = vi.fn();
  const visibleFile = vi.fn();
  await render(
    <>
      <div hidden>{zone(hiddenFile)}</div>
      {zone(visibleFile)}
    </>,
  );
  hitTest.mockReturnValue(host.querySelectorAll("button")[1]);
  await emit({ type: "drop", paths: ["/media/paint.png"], position });
  expect(hiddenFile).not.toHaveBeenCalled();
  expect(visibleFile).toHaveBeenCalledOnce();
  readFileNative.mockClear();
  hitTest.mockReturnValue(document.body);
  await emit({ type: "over", position });
  await emit({ type: "drop", paths: ["/media/paint.png"], position });
  expect(readFileNative).not.toHaveBeenCalled();
  hitTest.mockReturnValue(null);
  await emit({ type: "drop", paths: ["/media/paint.png"], position });
  expect(readFileNative).not.toHaveBeenCalled();
});

it("禁用和恢复读取最新状态与回调，桌面不重复消费 HTML 拖放", async () => {
  const oldFile = vi.fn();
  const onFile = vi.fn();
  await render(zone(oldFile));
  await render(zone(onFile, true));
  await emit({ type: "over", position });
  await emit({ type: "drop", paths: ["/media/paint.png"], position });
  expect(readFileNative).not.toHaveBeenCalled();
  await render(zone(onFile));
  await emit({ type: "drop", paths: ["/media/paint.png"], position });
  expect(oldFile).not.toHaveBeenCalled();
  expect(onFile).toHaveBeenCalledOnce();
  expect(onDragDropEvent).toHaveBeenCalledOnce();
  await act(async () =>
    host
      .querySelector("section")
      ?.dispatchEvent(dropEvent(new File(["png"], "duplicate.png"))),
  );
  expect(onFile).toHaveBeenCalledOnce();
});

it("较早的文件读取结果不会覆盖新文件", async () => {
  const first = deferred<File>();
  const onFile = vi.fn();
  readFileNative.mockReturnValueOnce(first.promise);
  await render(zone(onFile));
  await emit({ type: "drop", paths: ["/media/first.png"], position });
  await emit({ type: "drop", paths: ["/media/second.png"], position });
  await act(async () => first.resolve(new File(["old"], "first.png")));
  expect(onFile).toHaveBeenCalledOnce();
  expect(onFile.mock.calls[0][0].name).toBe("paint.png");
});

it.each(["更换", "清空"])("读取期间%s文件会废弃旧拖放结果", async (action) => {
  const pending = deferred<File>();
  const onFile = vi.fn();
  const picked = new File(["new"], "picked.png");
  readFileNative.mockReturnValueOnce(pending.promise);
  pickFileNative.mockResolvedValue(picked);
  await render(zone(onFile, false, true));
  await emit({ type: "drop", paths: ["/media/old.png"], position });
  const button = [...host.querySelectorAll("button")].find(
    (item) => item.textContent === action,
  )!;
  await act(async () => button.click());
  await act(async () => pending.resolve(new File(["old"], "old.png")));
  if (action === "更换") expect(onFile).toHaveBeenCalledExactlyOnceWith(picked);
  else expect(onFile).not.toHaveBeenCalled();
});

it.each(["隐藏", "禁用", "卸载"])("读取期间%s时丢弃晚到文件", async (state) => {
  const pending = deferred<File>();
  const onFile = vi.fn();
  readFileNative.mockReturnValueOnce(pending.promise);
  await render(zone(onFile));
  await emit({ type: "drop", paths: ["/media/paint.png"], position });
  if (state === "隐藏") host.hidden = true;
  if (state === "禁用") await render(zone(onFile, true));
  if (state === "卸载") await render(null);
  await act(async () => pending.resolve(new File(["png"], "paint.png")));
  expect(onFile).not.toHaveBeenCalled();
  if (state === "卸载") expect(unlisten).toHaveBeenCalledOnce();
});

it("文件读取和订阅失败均显示错误，不静默忽略或自动重试", async () => {
  const onFile = vi.fn();
  readFileNative.mockRejectedValueOnce(new Error("Read failed"));
  await render(zone(onFile));
  await emit({ type: "drop", paths: ["/media/paint.png"], position });
  expect(onFile).not.toHaveBeenCalled();
  expect(toastError).toHaveBeenCalledOnce();
  expect(readFileNative).toHaveBeenCalledOnce();
  await render(null);
  onDragDropEvent.mockRejectedValueOnce(new Error("Listen failed"));
  await render(zone(onFile));
  expect(toastError).toHaveBeenCalledTimes(2);
  expect(onDragDropEvent).toHaveBeenCalledTimes(2);
});

it("卸载后才完成的原生事件注册立即解除", async () => {
  const pending = deferred<() => void>();
  onDragDropEvent.mockReturnValueOnce(pending.promise);
  await render(zone());
  await render(null);
  await act(async () => pending.resolve(unlisten));
  expect(unlisten).toHaveBeenCalledOnce();
});

it("桌面端点击整块区域即可选择文件，不再展示额外按钮", async () => {
  const onFile = vi.fn();
  const picked = new File(["png"], "clicked.png", { type: "image/png" });
  pickFileNative.mockResolvedValue(picked);
  await render(zone(onFile));
  const buttons = host.querySelectorAll("button");
  expect(buttons).toHaveLength(1);
  expect(buttons[0].textContent).toContain("拖放文件到此处或选择文件");
  expect(buttons[0].textContent).not.toContain("选择文件按钮");
  await act(async () => buttons[0].click());
  expect(pickFileNative).toHaveBeenCalledOnce();
  expect(onFile).toHaveBeenCalledExactlyOnceWith(picked);
});

it("桌面浏览器保留 HTML 文件拖放", async () => {
  const onFile = vi.fn();
  isTauriRuntime.mockReturnValue(false);
  await render(zone(onFile));
  const file = new File(["png"], "browser.png");
  await act(async () =>
    host.querySelector("section")?.dispatchEvent(dropEvent(file)),
  );
  expect(onDragDropEvent).not.toHaveBeenCalled();
  expect(onFile).toHaveBeenCalledExactlyOnceWith(file);
});

it("移动端只通过按钮选择文件，不订阅或消费拖放，也不显示拖放提示", async () => {
  const onFile = vi.fn();
  isMobilePlatform.mockReturnValue(true);
  await render(zone(onFile));
  expect(onDragDropEvent).not.toHaveBeenCalled();
  expect(host.textContent).toContain("选择一张图片");
  expect(host.textContent).not.toContain("拖放");
  const event = dropEvent(new File(["png"], "dropped.png"));
  await act(async () => host.querySelector("section")?.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(false);
  expect(onFile).not.toHaveBeenCalled();
  const input = host.querySelector("input")!;
  const click = vi.spyOn(input, "click");
  await act(async () => host.querySelector("button")?.click());
  expect(click).toHaveBeenCalledOnce();
  const file = new File(["png"], "picked.png");
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () =>
    input.dispatchEvent(new Event("change", { bubbles: true })),
  );
  expect(onFile).toHaveBeenCalledExactlyOnceWith(file);
});
