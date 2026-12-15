import {
  createRootRoute,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect } from "react";

import { ActivityProvider } from "~/features/activity/ActivityProvider";
import { useCommandPaletteStore } from "~/features/command-palette/store";
import MusicRuntime from "~/features/music/MusicRuntime";
import { MobileBackNavigation } from "~/features/navigation/MobileBackNavigation";
import ModuleNavigationFrame from "~/features/navigation/ModuleNavigationFrame";
import { navigationContext } from "~/features/navigation/navigation-context";
import { useStartupNavigation } from "~/features/navigation/use-startup-navigation";
import { SelectionRuntime } from "~/features/translation/selection/integration";
import { isMacosPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";
import { useTransfersStore } from "~/store/transfers";

const CommandPalette = lazy(
  () => import("~/features/command-palette/CommandPalette"),
);
const TransferDock = lazy(() => import("~/features/transfers/TransferDock"));

/** 仅在存在传输记录时按需加载传输坞与动画依赖，避免首屏预加载 GSAP。 */
function ActiveTransferDock({
  hidden,
  onOpenActivity,
}: {
  hidden: boolean;
  onOpenActivity: () => void;
}) {
  const hasTransfers = useTransfersStore((state) => state.transfers.length > 0);
  if (hidden || !hasTransfers) return null;
  return (
    <Suspense fallback={null}>
      <TransferDock onOpenActivity={onOpenActivity} />
    </Suspense>
  );
}

/** 全局监听 ⌘K / Ctrl+K，仅在首次打开命令面板时按需加载面板分包。 */
function ActiveCommandPalette() {
  const open = useCommandPaletteStore((state) => state.open);
  const toggle = useCommandPaletteStore((state) => state.toggle);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "k") return;
      const macos = isMacosPlatform();
      // macOS 仅响应 ⌘K，避免劫持终端与输入框内的 Ctrl+K（行尾删除）；
      // 非 macOS 平台在聚焦 SSH 终端（.xterm）时同样将 Ctrl+K 留给远端 shell。
      const trigger = macos
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey;
      if (!trigger) return;
      const target = event.target as HTMLElement | null;
      if (!macos && target?.closest(".xterm")) return;
      event.preventDefault();
      toggle();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <CommandPalette />
    </Suspense>
  );
}

function RootLayout() {
  useStartupNavigation();
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const search = useRouterState({ select: (state) => state.location.search });
  const showGames = useSettingsStore((state) => state.showGames);
  const navigation = navigationContext(pathname, search, showGames);
  const isActivityPage = pathname.replace(/\/+$/, "") === "/activity";
  return (
    <ActivityProvider>
      <SelectionRuntime />
      <MusicRuntime />
      <MobileBackNavigation />
      <div className="app-shell">
        {navigation ? (
          <ModuleNavigationFrame
            active={navigation.active}
            primary={navigation.primary}
          >
            <Outlet />
          </ModuleNavigationFrame>
        ) : (
          <div className="bg-background flex h-full min-h-0 flex-col">
            <div className="min-h-0 min-w-0 flex-1">
              <Outlet />
            </div>
          </div>
        )}
      </div>
      <ActiveTransferDock
        hidden={isActivityPage}
        onOpenActivity={() =>
          void navigate({ to: "/activity", search: { tab: "tasks" } })
        }
      />
      <ActiveCommandPalette />
    </ActivityProvider>
  );
}

export const Route = createRootRoute({
  component: RootLayout,
});
