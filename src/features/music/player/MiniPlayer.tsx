import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import {
  ChevronUp,
  ListMusic,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  X,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef } from "react";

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
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useMediaQuery } from "~/lib/use-media-query";
import { useDockOffsetStore } from "~/store/dock-offset";
import { useSettingsStore } from "~/store/settings";

import { resolveTrackMeta } from "../downloads/download-store";
import { downloadsQuery } from "../queries";
import QueueSheet from "../queue/QueueSheet";
import {
  controlMusic,
  dismissMiniPlayer,
  isMusicAudible,
  timestamp,
  useMusicSession,
} from "../session";
import FavoriteButton from "../tracks/FavoriteButton";
import MusicArtwork from "../tracks/MusicArtwork";
import { useMusicActions } from "../tracks/use-music-actions";
import { useMusicViewStore } from "../view-state";
import { currentPlaybackIntent, playbackLabels } from "./playback";
import PlayerControls from "./PlayerControls";
import PlayingIndicator from "./PlayingIndicator";
import SleepTimerButton from "./SleepTimerButton";
import { useMiniPlayerSurface } from "./visibility";
import VolumeControl from "./VolumeControl";

export default function MiniPlayer() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const wide = useMediaQuery("(min-width: 64rem)");
  const actions = useMusicActions();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const state = useMusicSession((store) => store.snapshot);
  const playbackProgress = useMusicSession((store) => store.playbackProgress);
  const queueDocked = useMusicViewStore((store) => store.queueDocked);
  const setMinimized = useSettingsStore(
    (store) => store.setMusicMiniPlayerMinimized,
  );
  const toggleQueueDocked = useMusicViewStore(
    (store) => store.toggleQueueDocked,
  );
  const setMiniPlayerHeight = useDockOffsetStore(
    (store) => store.setMiniPlayerHeight,
  );
  const surface = useMiniPlayerSurface();
  const containerRef = useRef<HTMLElement>(null);

  const track = state.queue.find(
    (entry) => entry.id === state.currentId,
  )?.track;
  const hidden = !track || surface !== "bottom";
  const downloads = useQuery({
    ...downloadsQuery(),
    enabled: !hidden,
  });

  // 仅随显隐变化挂载 ResizeObserver，避免播放/暂停状态切换时短暂回落为 0 引发浮层跳动。
  useEffect(() => {
    const element = containerRef.current;
    if (hidden || !element) {
      setMiniPlayerHeight(0);
      return;
    }

    const report = () => {
      setMiniPlayerHeight(Math.round(element.getBoundingClientRect().height));
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => {
      observer.disconnect();
      setMiniPlayerHeight(0);
    };
  }, [hidden, setMiniPlayerHeight]);

  const visible = !hidden && !!track;
  const meta = track ? resolveTrackMeta(track, downloads.data) : null;
  const title = meta?.title ?? "";
  const intent = currentPlaybackIntent(state.status);
  // 与 MusicPage 右侧停靠队列的 `lg`（64rem）断点保持完全一致，避免 768–1023px 间按钮无响应。
  const canToggleDockedQueue = wide && path === "/music";
  const progressPercent =
    playbackProgress.duration > 0
      ? Math.min(
          100,
          Math.max(
            0,
            (playbackProgress.position / playbackProgress.duration) * 100,
          ),
        )
      : 0;
  const minimizeLabel = t({
    message: "收起到侧栏",
    comment: "将桌面底部迷你播放器收纳到侧边栏，不中断播放",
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

  const trackMeta =
    track && meta ? (
      <>
        <span className="group/art relative size-9 shrink-0">
          <MusicArtwork
            url={track.artworkUrl}
            customKey={meta.key}
            hasCustomArtwork={meta.hasCustomArtwork}
            customRevision={meta.artworkRevision}
            className="rounded-md"
          />
          {!state.error ? (
            <span
              aria-hidden
              className="bg-background/80 absolute inset-0 flex items-center justify-center rounded-md opacity-0 transition-opacity group-hover/link:opacity-100 motion-reduce:transition-none"
            >
              <ChevronUp className="size-4" />
            </span>
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            {state.status === "playing" ? (
              <span className="text-primary shrink-0">
                <PlayingIndicator />
              </span>
            ) : null}
            <span className="truncate text-sm font-medium">{title}</span>
          </span>
          <span
            className={cn(
              "truncate text-xs",
              state.error ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {state.error ? <Trans>播放遇到问题，点此重试</Trans> : meta.creator}
          </span>
        </span>
      </>
    ) : null;

  return (
    <AnimatePresence>
      {visible && track ? (
        <m.section
          key="mini-player"
          ref={containerRef}
          data-slot="mini-player"
          aria-label={t({
            message: "迷你播放器",
            comment: "全局底部音乐控制栏",
          })}
          initial={{ opacity: 0, y: 12 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: SURFACE_ENTER_TRANSITION,
          }}
          exit={{
            opacity: 0,
            y: 12,
            transition: SURFACE_EXIT_TRANSITION,
          }}
          className="ui-density-adaptive border-border/80 bg-surface/95 shrink-0 border-t pb-[var(--safe-bottom,0px)] backdrop-blur-xs in-data-[bottom-navigation=visible]:pb-0 md:pb-0"
        >
          <div
            role="progressbar"
            aria-label={t({ message: "播放进度" })}
            aria-valuemin={0}
            aria-valuemax={playbackProgress.duration || 1}
            aria-valuenow={playbackProgress.position}
            className="bg-muted h-0.5"
          >
            <div
              className="bg-primary h-full transition-[width] duration-200 ease-linear motion-reduce:transition-none"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-1.5 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-3 md:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {state.error ? (
                <button
                  type="button"
                  disabled={actions.busy}
                  onClick={() =>
                    void actions.run(() => controlMusic({ type: "play" }))
                  }
                  aria-label={t({
                    message: `重试播放：${title}`,
                    comment: "迷你播放器出错时直接重试播放",
                  })}
                  className="group/link focus-visible:ring-ring flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 self-stretch rounded-md text-left outline-none focus-visible:ring-2 md:min-h-0"
                >
                  {trackMeta}
                </button>
              ) : (
                <Link
                  to="/music/player"
                  className="group/link focus-visible:ring-ring flex min-h-11 min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-md outline-none focus-visible:ring-2 md:min-h-0"
                >
                  {trackMeta}
                </Link>
              )}
            </div>

            {/* 移动端空间有限：仅保留播放/暂停与下一首；点击左侧直达完整播放器查看队列。 */}
            {!desktop ? (
              <div className="flex shrink-0 items-center gap-0.5">
                <Button
                  type="button"
                  variant="soft"
                  size="icon-sm"
                  className="rounded-full"
                  disabled={!state.currentId || actions.busy}
                  aria-label={t(playbackLabels[intent])}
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
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={!state.currentId || actions.busy}
                  aria-label={t({
                    message: "下一首",
                    comment: "播放下一首歌曲",
                  })}
                  onClick={() =>
                    void actions.run(() => controlMusic({ type: "next" }))
                  }
                >
                  <SkipForward aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={actions.busy}
                  aria-label={closeLabel}
                  onClick={closePlayer}
                >
                  <X aria-hidden />
                </Button>
              </div>
            ) : (
              <>
                <div className="flex shrink-0 items-center justify-center gap-2">
                  <PlayerControls compact />
                  <span className="text-muted-foreground hidden font-mono text-[11px] tabular-nums lg:inline">
                    {timestamp(playbackProgress.position)} /{" "}
                    {timestamp(playbackProgress.duration)}
                  </span>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-0.5">
                  <span className="hidden lg:contents">
                    <FavoriteButton track={track} size="icon-sm" />
                    <SleepTimerButton size="icon-sm" />
                  </span>
                  <VolumeControl presentation="popover" size="icon-sm" />
                  {canToggleDockedQueue ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant={queueDocked ? "soft" : "ghost"}
                          size="icon-sm"
                          aria-pressed={queueDocked}
                          aria-label={t({
                            message: "播放队列",
                            comment: "打开播放队列",
                          })}
                          onClick={toggleQueueDocked}
                        >
                          <ListMusic aria-hidden />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <Trans>播放队列</Trans>
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <QueueSheet size="icon-sm" />
                  )}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={minimizeLabel}
                        onClick={() => setMinimized(true)}
                      >
                        <Minimize2 aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{minimizeLabel}</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={actions.busy}
                        aria-label={closeLabel}
                        onClick={closePlayer}
                      >
                        <X aria-hidden />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{closeLabel}</TooltipContent>
                  </Tooltip>
                </div>
              </>
            )}
          </div>
        </m.section>
      ) : null}
    </AnimatePresence>
  );
}
