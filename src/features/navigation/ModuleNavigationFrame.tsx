import { lazy, type ReactNode, Suspense } from "react";

import { useMusicSession } from "~/features/music/session";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useSettingsStore } from "~/store/settings";

import BottomNavigationMobile from "./BottomNavigation.mobile";
import { navigationItems, type NavigationSection } from "./NavigationItems";
import NavigationRailDesktop from "./NavigationRail.desktop";

const MiniPlayer = lazy(() => import("~/features/music/player/MiniPlayer"));

function ActiveMiniPlayer() {
  const hasCurrentTrack = useMusicSession(({ snapshot }) =>
    snapshot.queue.some((entry) => entry.id === snapshot.currentId),
  );
  if (!hasCurrentTrack) return null;
  return (
    <Suspense fallback={null}>
      <MiniPlayer />
    </Suspense>
  );
}

/** 展示框架不拥有页面状态；换导航布局时 children 保持在同一挂载位置。 */
export default function ModuleNavigationFrame({
  children,
  active,
  primary,
}: {
  children: ReactNode;
  active: NavigationSection;
  primary: boolean;
}) {
  const wide = useDesktopLayout();
  const showGames = useSettingsStore((state) => state.showGames);
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const visibility = useSettingsStore((state) => state.homeEntryVisibility);
  const items = navigationItems(showGames, hiddenCategories, visibility);
  return (
    <div
      data-bottom-inset="scroll"
      data-bottom-navigation={!wide && primary ? "visible" : undefined}
      className="flex h-full min-h-0"
    >
      {wide ? <NavigationRailDesktop items={items} active={active} /> : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 min-w-0 flex-1">{children}</div>
        <ActiveMiniPlayer />
        {!wide && primary ? (
          <BottomNavigationMobile items={items} active={active} />
        ) : null}
      </div>
    </div>
  );
}
