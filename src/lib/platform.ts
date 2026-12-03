/**
 * 平台检测，用于限制仅桌面端可用的功能（更新器、开机自启）。
 * 不依赖 os 插件也能工作：Tauri 移动端 webview 会在 user agent 中
 * 上报 Android/iOS。
 */
import { redirect } from "@tanstack/react-router";

const buildPlatform =
  typeof __MFTP_PLATFORM__ === "undefined" ? "web" : __MFTP_PLATFORM__;

export function isMobilePlatform(): boolean {
  return buildPlatform === "web"
    ? /android|iphone|ipad/i.test(navigator.userAgent)
    : buildPlatform === "android" || buildPlatform === "ios";
}

export function isAndroidPlatform(): boolean {
  return buildPlatform === "web"
    ? /android/i.test(navigator.userAgent)
    : buildPlatform === "android";
}

export function isIosPlatform(): boolean {
  return buildPlatform === "web"
    ? /iphone|ipad|ipod/i.test(navigator.userAgent)
    : buildPlatform === "ios";
}

export function isDesktopPlatform(): boolean {
  return !isMobilePlatform();
}

/** 构建平台是能力依据；浏览器开发用系统标识区分 macOS。 */
export function isMacosPlatform(): boolean {
  return (
    buildPlatform === "macos" ||
    (buildPlatform === "web" &&
      !isMobilePlatform() &&
      /mac/i.test(navigator.platform))
  );
}

/** 生产端以编译目标为准，Tauri 开发服务器共用 web 入口。 */
export function selectionTranslationSupportedPlatform(): boolean {
  if (buildPlatform !== "web")
    return buildPlatform === "macos" || buildPlatform === "windows";
  return !isMobilePlatform() && /^(mac|win)/i.test(navigator.platform);
}

export function macosOnlyGuard(): void {
  if (!isMacosPlatform()) throw redirect({ to: "/" });
}

/** rsync 首版仅随 macOS/Linux 产物提供；开发态 web 视为可用。 */
export function rsyncSupportedPlatform(): boolean {
  return !["windows", "android", "ios"].includes(buildPlatform);
}

/**
 * 仅桌面端工具的路由守卫（`beforeLoad`）：在移动端重定向回首页，
 * 避免通过 URL 或残留的“上次工具”状态访问到被隐藏的入口。
 */
export function desktopOnlyGuard(): void {
  if (isMobilePlatform()) {
    throw redirect({ to: "/" });
  }
}

export function isUpdaterPlatform(): boolean {
  return (
    isDesktopPlatform() ||
    (isAndroidPlatform() &&
      typeof window !== "undefined" &&
      "__TAURI_INTERNALS__" in window)
  );
}
