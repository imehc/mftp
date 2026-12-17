import "./App.css";

import { RouterProvider } from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import React from "react";
import ReactDOM from "react-dom/client";

import { AppRuntime } from "~/app/AppRuntime";
import QueryProvider from "~/app/QueryProvider";
import { AppErrorBoundary } from "~/components/AppErrorBoundary";
import { MotionProvider } from "~/components/motion";
import { Toaster } from "~/components/ui/sonner";
import { TooltipProvider } from "~/components/ui/tooltip";
import ResetBoundary from "~/features/about/ResetBoundary";
import { UpdaterDialog } from "~/features/updater/integration";
import { activateAppLocale, AppI18nProvider } from "~/i18n/I18nProvider";
import { restoreStoredAppearance } from "~/lib/initial-appearance";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import {
  FLOATING_DOCK_EDGE_PX,
  FLOATING_DOCK_WIDTH,
  useDockOffsetStore,
} from "~/store/dock-offset";
import { useSettingsStore } from "~/store/settings";

import { router } from "./router";

restoreStoredAppearance();

// 生产构建：屏蔽 WebView 默认的右键菜单（Back / Reload 等会破坏 SPA 的
// 单页体验）。但在可编辑元素和文本选中处保留，以便使用原生复制 /
// 粘贴；开发环境则完全保留，方便调试。
if (import.meta.env.PROD) {
  window.addEventListener("contextmenu", (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, [contenteditable]")) return;
    if (window.getSelection()?.toString()) return;
    event.preventDefault();
  });
}

function mountApp() {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      {/* 纯客户端首屏已在 render 前恢复主题；禁用库为 SSR 输出的内联脚本。 */}
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        scriptProps={{ type: "application/x-next-themes" }}
      >
        <AppI18nProvider>
          <MotionProvider>
            <TooltipProvider>
              <AppErrorBoundary>
                <ResetBoundary>
                  <QueryProvider>
                    <AppRuntime />
                    <RouterProvider router={router} />
                    <UpdaterDialog />
                  </QueryProvider>
                </ResetBoundary>
              </AppErrorBoundary>
            </TooltipProvider>
            <AppToaster />
          </MotionProvider>
        </AppI18nProvider>
      </ThemeProvider>
    </React.StrictMode>,
  );
}

void activateAppLocale(useSettingsStore.getState().locale).finally(mountApp);

/**
 * 右下角浮层只有一个栈：传输坞占最底层，toast 按坞上报的高度往上让位，
 * 宽度、圆角和右边距与坞一致，避免两个卡片叠在一起时边缘错位。
 */
function AppToaster() {
  const offset = useDockOffsetStore((state) => state.offset);
  const miniPlayerHeight = useDockOffsetStore(
    (state) => state.miniPlayerHeight,
  );
  const bottomNavHeight = useDockOffsetStore((state) => state.bottomNavHeight);
  const wide = useDesktopLayout();
  const bottomChrome = bottomNavHeight + miniPlayerHeight;
  const desktopBottom =
    offset > 0 ? offset : miniPlayerHeight + FLOATING_DOCK_EDGE_PX;
  // 移动端底栏（BottomNavigationMobile / MiniPlayer）已自带 --safe-bottom，无底栏时补齐安全区。
  const mobileBottom =
    offset > 0
      ? offset
      : bottomChrome > 0
        ? bottomChrome + 12
        : "calc(max(12px, var(--safe-bottom, 0px)))";
  return (
    <Toaster
      position="bottom-right"
      offset={{ right: FLOATING_DOCK_EDGE_PX, bottom: desktopBottom }}
      mobileOffset={{ left: 12, right: 12, bottom: mobileBottom }}
      style={
        {
          "--border-radius": "0.75rem",
          // 与传输坞（md:w-88 = 22rem）严格同宽；移动端交给 sonner 自适应，坞本身也是满宽。
          ...(wide ? { "--width": FLOATING_DOCK_WIDTH } : {}),
        } as React.CSSProperties
      }
    />
  );
}
