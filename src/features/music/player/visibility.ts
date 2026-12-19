import { useRouterState } from "@tanstack/react-router";

import type { MusicStatus } from "~/bindings";
import { isMusicEntryHidden } from "~/features/home/entries";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { type MusicMiniPlayerMode, useSettingsStore } from "~/store/settings";

import { isMusicAudible, useMusicSession } from "../session";

export type MiniPlayerSurface = "hidden" | "bottom" | "sidebar";

export interface MiniPlayerVisibilityInput {
  hasCurrentTrack: boolean;
  status: MusicStatus;
  pathname: string;
  musicEntryHidden: boolean;
  mode: MusicMiniPlayerMode;
  sessionActivated: boolean;
  dismissed: boolean;
  desktop: boolean;
  minimized: boolean;
}

/** 统一计算音乐迷你播放栏的承载位置，保证底栏与侧栏微胶囊共用同一套显隐契约。 */
export function resolveMiniPlayerSurface({
  hasCurrentTrack,
  status,
  pathname,
  musicEntryHidden,
  mode,
  sessionActivated,
  dismissed,
  desktop,
  minimized,
}: MiniPlayerVisibilityInput): MiniPlayerSurface {
  if (!hasCurrentTrack) return "hidden";
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/music/player") return "hidden";

  const surface: MiniPlayerSurface =
    desktop && minimized ? "sidebar" : "bottom";
  const isMusicPage = path === "/music" || path.startsWith("/music/");
  const audible = isMusicAudible(status);

  // 正在发声时始终保留可见控制入口，防止外部媒体键或关闭失败导致有声无控。
  if (musicEntryHidden) {
    if (audible) return surface;
    return isMusicPage && !dismissed ? surface : "hidden";
  }

  if (dismissed && !audible) return "hidden";
  if (isMusicPage) return surface;
  if (mode === "music-only") return "hidden";
  if (mode === "always") return surface;
  return sessionActivated || audible ? surface : "hidden";
}

export function useMiniPlayerSurface(): MiniPlayerSurface {
  const desktop = useDesktopLayout();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const hasCurrentTrack = useMusicSession(({ snapshot }) =>
    snapshot.queue.some((entry) => entry.id === snapshot.currentId),
  );
  const status = useMusicSession((state) => state.snapshot.status);
  const sessionActivated = useMusicSession((state) => state.sessionActivated);
  const dismissed = useMusicSession((state) => state.miniPlayerDismissed);
  const hiddenCategories = useSettingsStore(
    (state) => state.hiddenHomeCategories,
  );
  const visibility = useSettingsStore((state) => state.homeEntryVisibility);
  const mode = useSettingsStore((state) => state.musicMiniPlayerMode);
  const minimized = useSettingsStore((state) => state.musicMiniPlayerMinimized);

  return resolveMiniPlayerSurface({
    hasCurrentTrack,
    status,
    pathname,
    musicEntryHidden: isMusicEntryHidden(hiddenCategories, visibility),
    mode,
    sessionActivated,
    dismissed,
    desktop,
    minimized,
  });
}
