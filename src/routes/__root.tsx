import {
  createRootRoute,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { ActivityProvider } from "~/features/activity/ActivityProvider";
import { ActiveCommandPalette } from "~/features/command-palette/ActiveCommandPalette";
import MusicRuntime from "~/features/music/MusicRuntime";
import { MobileBackNavigation } from "~/features/navigation/MobileBackNavigation";
import ModuleNavigationFrame from "~/features/navigation/ModuleNavigationFrame";
import { navigationContext } from "~/features/navigation/navigation-context";
import { useStartupNavigation } from "~/features/navigation/use-startup-navigation";
import { SelectionRuntime } from "~/features/translation/selection/integration";
import { useSettingsStore } from "~/store/settings";
import { useTransfersStore } from "~/store/transfers";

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
