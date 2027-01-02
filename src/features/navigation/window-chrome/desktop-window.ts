import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { listenWindowChromeFullscreen, listenWindowResize } from "~/lib/events";
import { isDesktopPlatform, isMacosPlatform } from "~/lib/platform";

export type DesktopWindowPlatform = "macos" | "windows" | "linux";

export type WindowAction = "minimize" | "maximize" | "close";

export function desktopWindowPlatform(): DesktopWindowPlatform | null {
  if (!isTauri() || !isDesktopPlatform()) return null;
  const target =
    typeof __MFTP_PLATFORM__ === "undefined" ? "web" : __MFTP_PLATFORM__;
  if (target === "macos" || target === "windows" || target === "linux")
    return target;
  if (isMacosPlatform()) return "macos";
  return /win/i.test(navigator.platform) ? "windows" : "linux";
}

export function runWindowAction(action: WindowAction): Promise<void> {
  const window = getCurrentWindow();
  if (action === "minimize") return window.minimize();
  if (action === "maximize") return window.toggleMaximize();
  return window.close();
}

/** 先订阅再读状态；窗口连续缩放或卸载时丢弃迟到响应。 */
export function observeWindowMaximized(
  receive: (maximized: boolean) => void,
  onError: (error: unknown) => void,
) {
  return observeWindowState(
    () => getCurrentWindow().isMaximized(),
    receive,
    onError,
  );
}

export function observeWindowFullscreen(
  receive: (fullscreen: boolean) => void,
  onError: (error: unknown) => void,
) {
  return observeWindowState(
    () => getCurrentWindow().isFullscreen(),
    receive,
    onError,
    listenWindowChromeFullscreen,
  );
}

function observeWindowState(
  read: () => Promise<boolean>,
  receive: (value: boolean) => void,
  onError: (error: unknown) => void,
  subscribe?: (receive: (value: boolean) => void) => Promise<() => void>,
) {
  let disposed = false;
  let generation = 0;
  let unlisten: (() => void) | undefined;

  async function refresh() {
    const request = ++generation;
    try {
      const value = await read();
      if (!disposed && request === generation) receive(value);
    } catch (error) {
      if (!disposed && request === generation) onError(error);
    }
  }

  // 全屏阶段事件比 isFullscreen 更早表明退出意图；不让迟到初始读取覆盖它。
  const initialGeneration = generation;
  const subscription = subscribe
    ? subscribe((value) => {
        generation++;
        if (!disposed) receive(value);
      })
    : listenWindowResize(() => void refresh());

  void subscription
    .then((listener) => {
      if (disposed) listener();
      else {
        unlisten = listener;
        if (generation === initialGeneration) void refresh();
      }
    })
    .catch((error: unknown) => {
      if (!disposed) onError(error);
    });

  return () => {
    disposed = true;
    generation++;
    unlisten?.();
  };
}
