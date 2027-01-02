import { isTauri } from "@tauri-apps/api/core";
import { useTheme } from "next-themes";
import { useEffect, useLayoutEffect } from "react";

import { installGameSessionRuntime } from "~/features/games/engine/session-registry";
import { installLanStatusRuntime } from "~/features/lan-transfer/status";
import { installMcpStatusRuntime } from "~/features/mcp/status";
import { installPoetrySyncRuntime } from "~/features/poetry/sync-progress";
import { installTransferRuntime } from "~/features/transfers/runtime/transferRuntime";
import { checkForUpdateOnLaunch } from "~/features/updater/integration";
import { applyAppIcon } from "~/lib/app-icon";
import { ensureCjkFontLoaded } from "~/lib/cjk-font-loader";
import {
  applyCjkFont,
  applyColorTheme,
  resolveCjkFont,
  resolveColorTheme,
} from "~/lib/color-theme";
import { applyDisplaySize } from "~/lib/display-size";
import * as ipc from "~/lib/ipc";
import { applyMaterial } from "~/lib/material-theme";
import { isDesktopPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

/**
 * 应用运行期：装配需要跨页面存活的后台同步（传输进度、诗词同步与游戏会话）。
 *
 * 具体订阅和状态变换归各自模块；这里只负责安装与清理，不实现业务逻辑。
 * 安装函数自身幂等，StrictMode 的重复挂载不会产生重复订阅。
 */
export function AppRuntime() {
  const { resolvedTheme } = useTheme();
  const material = useSettingsStore((state) => state.material);
  const colorTheme = useSettingsStore((state) => state.colorTheme);
  const displaySize = useSettingsStore((state) => state.displaySize);
  const cjkFont = useSettingsStore((state) => state.cjkFont);
  useEffect(() => {
    void checkForUpdateOnLaunch();
  }, []);
  useEffect(() => {
    const theme = resolvedTheme === "dark" ? "dark" : "light";
    applyAppIcon(theme);
  }, [resolvedTheme]);
  useEffect(() => {
    applyDisplaySize(displaySize);
  }, [displaySize]);
  // 外观由根运行期应用，不依赖旧设置菜单是否挂载。
  useLayoutEffect(() => {
    applyMaterial(material);
  }, [material]);
  useLayoutEffect(() => {
    applyColorTheme(resolveColorTheme(colorTheme));
  }, [colorTheme]);
  // 桌面端实时同步当前主题与有效日夜间模式到局域网传输服务：
  // 固定外观时跟随主应用，跟随系统时按宿主机系统自动切换，Web 端自动热更新。
  useEffect(() => {
    if (!isDesktopPlatform() || !isTauri() || !resolvedTheme) return;
    const mode = resolvedTheme === "dark" ? "dark" : "light";
    void ipc
      .lanTransferSyncAppearance(resolveColorTheme(colorTheme), mode)
      .catch(() => undefined);
  }, [colorTheme, resolvedTheme]);
  useEffect(() => {
    const resolved = resolveCjkFont(cjkFont);
    applyCjkFont(resolved);
    void ensureCjkFontLoaded(resolved).catch(() => undefined);
  }, [cjkFont]);
  useEffect(() => {
    const disposeTransfers = installTransferRuntime();
    const disposePoetry = installPoetrySyncRuntime();
    const disposeGames = installGameSessionRuntime();
    const disposeMcpStatus = installMcpStatusRuntime();
    const disposeLanStatus = installLanStatusRuntime();
    return () => {
      // 逆序清理；单个模块的清理失败不应阻止其他模块释放资源。
      disposeLanStatus();
      disposeMcpStatus();
      disposeGames();
      disposePoetry();
      disposeTransfers();
    };
  }, []);

  return null;
}
