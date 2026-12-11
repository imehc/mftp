import {
  createRootRoute,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { ActivityProvider } from "~/features/activity/ActivityProvider";
import MusicRuntime from "~/features/music/MusicRuntime";
import { MobileBackNavigation } from "~/features/navigation/MobileBackNavigation";
import ModuleNavigationFrame from "~/features/navigation/ModuleNavigationFrame";
import { navigationContext } from "~/features/navigation/navigation-context";
import { useStartupNavigation } from "~/features/navigation/use-startup-navigation";
import TransferDock from "~/features/transfers/TransferDock";
import { SelectionRuntime } from "~/features/translation/selection/integration";
import { useSettingsStore } from "~/store/settings";

const CommandPalette = lazy(
  () => import("~/features/command-palette/CommandPalette"),
);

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
      <TransferDock
        hidden={isActivityPage}
        onOpenActivity={() =>
          void navigate({ to: "/activity", search: { tab: "tasks" } })
        }
      />
      <Suspense fallback={null}>
        <CommandPalette />
      </Suspense>
    </ActivityProvider>
  );
}

export const Route = createRootRoute({
  component: RootLayout,
});
