import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  desktopWindowPlatform,
  observeWindowFullscreen,
  observeWindowMaximized,
  runWindowAction,
} from "./desktop-window";

const native = vi.hoisted(() => ({
  isTauri: vi.fn(),
  isDesktop: vi.fn(),
  isMacos: vi.fn(),
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
  isMaximized: vi.fn(),
  isFullscreen: vi.fn(),
  listenResize: vi.fn(),
  listenFullscreen: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ isTauri: native.isTauri }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => native }));
vi.mock("~/lib/platform", () => ({
  isDesktopPlatform: native.isDesktop,
  isMacosPlatform: native.isMacos,
}));
vi.mock("~/lib/events", () => ({
  listenWindowResize: native.listenResize,
  listenWindowChromeFullscreen: native.listenFullscreen,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  native.isTauri.mockReturnValue(true);
  native.isDesktop.mockReturnValue(true);
  vi.stubGlobal("__MFTP_PLATFORM__", "web");
  vi.stubGlobal("navigator", { platform: "Win32" });
});

afterEach(() => vi.unstubAllGlobals());

describe("桌面窗口平台与操作", () => {
  it("浏览器和移动端不启用桌面窗口控制", () => {
    native.isTauri.mockReturnValue(false);
    expect(desktopWindowPlatform()).toBeNull();
    native.isTauri.mockReturnValue(true);
    native.isDesktop.mockReturnValue(false);
    expect(desktopWindowPlatform()).toBeNull();
  });

  it.each(["macos", "windows", "linux"])("优先采用编译目标 %s", (platform) => {
    vi.stubGlobal("__MFTP_PLATFORM__", platform);
    expect(desktopWindowPlatform()).toBe(platform);
  });

  it("开发目标依据宿主系统识别", () => {
    expect(desktopWindowPlatform()).toBe("windows");
    vi.stubGlobal("navigator", { platform: "Linux x86_64" });
    expect(desktopWindowPlatform()).toBe("linux");
    native.isMacos.mockReturnValue(true);
    expect(desktopWindowPlatform()).toBe("macos");
  });

  it("按原生窗口生命周期请求关闭、最小化与最大化", async () => {
    await runWindowAction("minimize");
    await runWindowAction("maximize");
    await runWindowAction("close");
    expect(native.minimize).toHaveBeenCalledOnce();
    expect(native.toggleMaximize).toHaveBeenCalledOnce();
    expect(native.close).toHaveBeenCalledOnce();
  });
});

describe("原生窗口状态订阅", () => {
  it("实时缩放时丢弃较早返回的最大化状态", async () => {
    let resize!: () => void;
    const unlisten = vi.fn();
    native.listenResize.mockImplementation(async (listener: () => void) => {
      resize = listener;
      return unlisten;
    });
    const first = deferred<boolean>();
    const next = deferred<boolean>();
    native.isMaximized
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(next.promise);
    const receive = vi.fn();
    const errors = vi.fn();
    const dispose = observeWindowMaximized(receive, errors);
    await Promise.resolve();
    resize();
    next.resolve(true);
    await Promise.resolve();
    first.resolve(false);
    await Promise.resolve();
    expect(receive.mock.calls).toEqual([[true]]);
    expect(errors).not.toHaveBeenCalled();
    dispose();
    expect(unlisten).toHaveBeenCalledOnce();
  });

  it("卸载先于异步订阅完成时仍释放监听", async () => {
    const subscription = deferred<() => void>();
    const unlisten = vi.fn();
    native.listenFullscreen.mockReturnValue(subscription.promise);
    const receive = vi.fn();
    const dispose = observeWindowFullscreen(receive, vi.fn());
    dispose();
    subscription.resolve(unlisten);
    await Promise.resolve();
    expect(unlisten).toHaveBeenCalledOnce();
    expect(native.isFullscreen).not.toHaveBeenCalled();
    expect(receive).not.toHaveBeenCalled();
  });

  it("退出开始即让位，原生全屏查询的迟到结果不能把按钮移回去", async () => {
    let changed!: (value: boolean) => void;
    native.listenFullscreen.mockImplementation(
      async (listener: (value: boolean) => void) => {
        changed = listener;
        return vi.fn();
      },
    );
    const late = deferred<boolean>();
    native.isFullscreen.mockReturnValue(late.promise);
    const receive = vi.fn();
    const errors = vi.fn();
    const dispose = observeWindowFullscreen(receive, errors);
    await Promise.resolve();
    changed(false);
    late.resolve(true);
    await Promise.resolve();
    expect(receive.mock.calls).toEqual([[false]]);
    changed(true);
    expect(receive.mock.calls).toEqual([[false], [true]]);
    dispose();
    changed(false);
    await Promise.resolve();
    expect(receive).toHaveBeenCalledTimes(2);
    expect(errors).not.toHaveBeenCalled();
  });

  it("订阅建立期间已收到阶段事件时跳过初始全屏查询", async () => {
    native.listenFullscreen.mockImplementation(
      async (listener: (value: boolean) => void) => {
        listener(false);
        return vi.fn();
      },
    );
    const receive = vi.fn();
    const dispose = observeWindowFullscreen(receive, vi.fn());
    await Promise.resolve();
    expect(receive).toHaveBeenCalledWith(false);
    expect(native.isFullscreen).not.toHaveBeenCalled();
    dispose();
  });

  it("订阅失败后报告错误而不伪造窗口状态", async () => {
    const error = new Error("subscription failed");
    native.listenResize.mockRejectedValue(error);
    const receive = vi.fn();
    const errors = vi.fn();
    observeWindowMaximized(receive, errors);
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toHaveBeenCalledWith(error);
    expect(receive).not.toHaveBeenCalled();
  });
});
