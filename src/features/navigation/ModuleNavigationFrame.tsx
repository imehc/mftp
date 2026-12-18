import { useRouterState } from "@tanstack/react-router";
import {
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";

import { useMiniPlayerSurface } from "~/features/music/player/visibility";
import { prefersReducedMotion } from "~/lib/motion";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useDockOffsetStore } from "~/store/dock-offset";
import { useSettingsStore } from "~/store/settings";

import BottomNavigationMobile from "./BottomNavigation.mobile";
import { navigationItems, type NavigationSection } from "./NavigationItems";
import NavigationRailDesktop from "./NavigationRail.desktop";

const MiniPlayer = lazy(() => import("~/features/music/player/MiniPlayer"));

function ActiveMiniPlayer() {
  const surface = useMiniPlayerSurface();
  const [activated, setActivated] = useState(surface === "bottom");
  if (surface === "bottom" && !activated) {
    setActivated(true);
  }
  if (!activated) return null;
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
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const contentRef = useRef<HTMLDivElement>(null);
  const previousPathRef = useRef(pathname);
  const showGames = useSettingsStore((state) => state.showGames);
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const visibility = useSettingsStore((state) => state.homeEntryVisibility);
  const miniPlayerHeight = useDockOffsetStore(
    (state) => state.miniPlayerHeight,
  );
  const items = navigationItems(showGames, hiddenCategories, visibility);
  const showBottomNavigation = !wide && primary;
  const hasBottomChrome =
    showBottomNavigation || (!wide && miniPlayerHeight > 0);

  // 普通主内容路由切换时做极轻 120ms 纯透明度过渡，不重挂子树也不与移动端返回快照冲突。
  useEffect(() => {
    if (previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;
    const node = contentRef.current;
    if (!node || typeof node.animate !== "function" || prefersReducedMotion()) {
      return;
    }
    try {
      if (
        typeof document !== "undefined" &&
        document.documentElement.matches(
          ":active-view-transition-type(mobile-back)",
        )
      ) {
        return;
      }
    } catch {
      // 不支持 View Transition 伪类的旧 WebView 直接跳过检查。
    }
    const animation = node.animate([{ opacity: 0.86 }, { opacity: 1 }], {
      duration: 120,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
    return () => {
      animation.cancel();
    };
  }, [pathname]);

  return (
    <div
      data-slot="module-navigation-frame"
      data-bottom-inset={hasBottomChrome ? "scroll" : undefined}
      data-bottom-navigation={showBottomNavigation ? "visible" : undefined}
      data-bottom-chrome={hasBottomChrome ? "visible" : undefined}
      className="flex h-full min-h-0"
    >
      {wide ? <NavigationRailDesktop active={active} /> : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={contentRef} className="min-h-0 min-w-0 flex-1">
          {children}
        </div>
        <ActiveMiniPlayer />
        {showBottomNavigation ? (
          <BottomNavigationMobile items={items} active={active} />
        ) : null}
      </div>
    </div>
  );
}
