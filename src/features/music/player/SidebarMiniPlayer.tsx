import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import { Maximize2, Pause, Play, RotateCcw, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";

import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  SURFACE_ENTER_TRANSITION,
  SURFACE_EXIT_TRANSITION,
} from "~/lib/motion";
import { useSettingsStore } from "~/store/settings";

import { resolveTrackMeta } from "../downloads/download-store";
import { downloadsQuery } from "../queries";
import {
  controlMusic,
  dismissMiniPlayer,
  isMusicAudible,
  useMusicSession,
} from "../session";
import MusicArtwork from "../tracks/MusicArtwork";
import { useMusicActions } from "../tracks/use-music-actions";
import { currentPlaybackIntent, playbackLabels } from "./playback";
import { useMiniPlayerSurface } from "./visibility";

/**
 * 桌面端底部播放栏最小化后收纳到主侧边栏的轻量播放微胶囊：
 * 展开与折叠态共享同一套 DOM 与封面实例，侧栏伸缩时封面不重建、不跳尺寸，平滑自然过渡。
 */
export default function SidebarMiniPlayer({
  collapsed,
}: {
  collapsed: boolean;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const state = useMusicSession((store) => store.snapshot);
  const playbackProgress = useMusicSession((store) => store.playbackProgress);
  const setMinimized = useSettingsStore(
    (store) => store.setMusicMiniPlayerMinimized,
  );
  const actions = useMusicActions();
  const surface = useMiniPlayerSurface();
  const track = state.queue.find(
    (entry) => entry.id === state.currentId,
  )?.track;
  const visible = surface === "sidebar" && !!track;
  const downloads = useQuery({ ...downloadsQuery(), enabled: visible });

  const meta = track ? resolveTrackMeta(track, downloads.data) : null;
  const title = meta?.title ?? "";
  const intent = currentPlaybackIntent(state.status);
  const playing = state.status === "playing";
  const progress =
    playbackProgress.duration > 0
      ? Math.min(
          100,
          Math.max(
            0,
            (playbackProgress.position / playbackProgress.duration) * 100,
          ),
        )
      : 0;
  const expandLabel = t({
    message: "展开播放条",
    comment: "将收纳到侧边栏的迷你播放器还原到底部",
  });
  const closeLabel = t({
    message: "关闭播放栏",
    comment: "关闭迷你播放器并暂停当前播放，保留队列",
  });

  function closePlayer() {
    if (isMusicAudible(state.status)) {
      void actions.run(async () => {
        await controlMusic({ type: "pause" });
        dismissMiniPlayer();
      });
      return;
    }
    dismissMiniPlayer();
  }

  const artworkNode =
    track && meta ? (
      <span className="relative block size-8 shrink-0">
        <MusicArtwork
          url={track.artworkUrl}
          customKey={meta.key}
          hasCustomArtwork={meta.hasCustomArtwork}
          customRevision={meta.artworkRevision}
          className="rounded-md"
        />
        {playing ? (
          <span
            aria-hidden
            className={cn(
              "bg-primary ring-background absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 transition-opacity duration-200 motion-safe:animate-pulse motion-reduce:transition-none",
              collapsed ? "opacity-100" : "opacity-0",
            )}
          />
        ) : null}
      </span>
    ) : null;

  return (
    <AnimatePresence>
      {visible && track && meta ? (
        <m.div
          key="sidebar-mini-player"
          initial={{ opacity: 0, y: 8, scale: 0.97 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
            transition: SURFACE_ENTER_TRANSITION,
          }}
          exit={{
            opacity: 0,
            y: 6,
            scale: 0.97,
            transition: SURFACE_EXIT_TRANSITION,
          }}
          className="px-2 pb-2"
        >
          <div
            className={cn(
              "border-sidebar-border bg-background/75 overflow-hidden rounded-lg border transition-colors duration-200 motion-reduce:transition-none",
              collapsed && playing && "border-primary/35",
            )}
          >
            <div
              className={cn(
                "flex items-center transition-[padding] duration-200 ease-out motion-reduce:transition-none",
                collapsed ? "p-[3px]" : "p-1.5",
              )}
            >
              {/* 同一封面按钮实例在折叠/展开间永不卸载重挂，保证封面缩放与位移零闪烁丝滑过渡。 */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => {
                      if (collapsed) setMinimized(false);
                      else void navigate({ to: "/music/player" });
                    }}
                    aria-label={collapsed ? `${expandLabel}：${title}` : title}
                    className="focus-visible:ring-sidebar-ring shrink-0 cursor-pointer rounded-md outline-none focus-visible:ring-2"
                  >
                    {artworkNode}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {collapsed ? `${title} · ${expandLabel}` : title}
                </TooltipContent>
              </Tooltip>

              <div
                aria-hidden={collapsed}
                className={cn(
                  "flex min-w-0 items-center gap-1 overflow-hidden transition-[max-width,opacity,margin] duration-200 ease-out motion-reduce:transition-none",
                  collapsed
                    ? "pointer-events-none ml-0 max-w-0 opacity-0"
                    : "ml-2 max-w-44 flex-1 opacity-100",
                )}
              >
                <Link
                  to="/music/player"
                  tabIndex={collapsed ? -1 : undefined}
                  title={title}
                  className="focus-visible:ring-sidebar-ring flex min-w-0 flex-1 flex-col rounded outline-none focus-visible:ring-2"
                >
                  <span className="truncate text-xs font-medium">{title}</span>
                  <span className="text-muted-foreground truncate text-[10px]">
                    {meta.creator}
                  </span>
                </Link>

                <div className="flex shrink-0 items-center gap-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    tabIndex={collapsed ? -1 : undefined}
                    disabled={actions.busy}
                    aria-label={t(playbackLabels[intent])}
                    title={t(playbackLabels[intent])}
                    onClick={() =>
                      void actions.run(() =>
                        controlMusic({
                          type: intent === "pause" ? "pause" : "play",
                        }),
                      )
                    }
                  >
                    {state.status === "loading" ? (
                      <Spinner />
                    ) : intent === "pause" ? (
                      <Pause aria-hidden />
                    ) : intent === "retry" || intent === "replay" ? (
                      <RotateCcw aria-hidden />
                    ) : (
                      <Play aria-hidden className="translate-x-px" />
                    )}
                  </Button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        tabIndex={collapsed ? -1 : undefined}
                        aria-label={expandLabel}
                        onClick={() => setMinimized(false)}
                      >
                        <Maximize2 aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="right">{expandLabel}</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        tabIndex={collapsed ? -1 : undefined}
                        disabled={actions.busy}
                        aria-label={closeLabel}
                        onClick={closePlayer}
                      >
                        <X aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="right">{closeLabel}</TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>

            <div className="bg-muted h-0.5 w-full">
              <div
                className="bg-primary h-full transition-[width] duration-200 ease-linear motion-reduce:transition-none"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
