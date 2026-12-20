import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Captions,
  FileText,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { musicLyricsAutoMatch, musicLyricsSave } from "~/lib/ipc";
import { prefersReducedMotion } from "~/lib/motion";
import { queryClient, queryScopeGuard } from "~/lib/query-client";

import type { ResolvedTrackMeta } from "../downloads/download-store";
import { currentPlaybackIntent, playbackLabels } from "../player/playback";
import { invalidateLyrics, lyricsQuery } from "../queries";
import { controlMusic, timestamp, useMusicSession } from "../session";
import { useMusicActions } from "../tracks/use-music-actions";
import {
  animateCenterScroll,
  findActiveLyricIndex,
  parseLrc,
  selectPreviewCredits,
} from "./lrc";
import LyricsMatchDialog from "./LyricsMatchDialog";

const OFFSET_STEP_MS = 500;
const COLLAPSED_CREDITS_LIMIT = 4;
const AUTO_MATCH_PENDING = new Map<string, Promise<void>>();
const AUTO_MATCH_SETTLED = new Set<string>();

/** 沉浸式全屏歌词舞台：顶部曲目与关闭返回封面，中部整区滚动歌词，底部只读进度与暂停/下一首。 */
export default function LyricsView({
  track,
  meta,
  onClose,
}: {
  track: MusicTrack;
  meta: ResolvedTrackMeta;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const state = useMusicSession((store) => store.snapshot);
  const playbackProgress = useMusicSession((store) => store.playbackProgress);
  const actions = useMusicActions();
  const [matchOpen, setMatchOpen] = useState(false);
  const [settledAttemptKey, setSettledAttemptKey] = useState<string | null>(
    null,
  );
  const [userScrolling, setUserScrolling] = useState(false);
  const [creditsExpanded, setCreditsExpanded] = useState(false);
  const [offsetSaving, setOffsetSaving] = useState(false);
  const scrollTimerRef = useRef<number | null>(null);
  const cancelScrollRef = useRef<(() => void) | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);
  const hasAutoScrolledRef = useRef(false);

  const lyrics = useQuery(lyricsQuery(meta.key));
  const record = lyrics.data ?? null;
  const hasLyrics = Boolean(
    record &&
    record.source !== "none" &&
    (record.syncedLyrics || record.plainLyrics),
  );

  // 仅当曲目已下载、经用户重命名整理过，且本地尚无任何歌词/未命中记录时自动静默匹配一次。
  const autoAttemptKey = `${meta.key}:${meta.artworkRevision}:${meta.title}:${meta.creator}`;
  const needsAutoMatch =
    Boolean(meta.download) &&
    meta.isCustomRenamed &&
    lyrics.isSuccess &&
    record === null;
  const autoMatching =
    needsAutoMatch &&
    !AUTO_MATCH_SETTLED.has(autoAttemptKey) &&
    settledAttemptKey !== autoAttemptKey;

  useEffect(() => {
    if (!needsAutoMatch || AUTO_MATCH_SETTLED.has(autoAttemptKey)) {
      return;
    }
    let cancelled = false;
    let task = AUTO_MATCH_PENDING.get(autoAttemptKey);
    if (!task) {
      const valid = queryScopeGuard(queryClient, "music");
      const duration = track.durationSeconds > 0 ? track.durationSeconds : null;
      task = musicLyricsAutoMatch(meta.key, meta.title, meta.creator, duration)
        .then(() => {
          if (valid()) {
            void invalidateLyrics(meta.key);
          }
        })
        .catch(() => {})
        .finally(() => {
          AUTO_MATCH_PENDING.delete(autoAttemptKey);
          AUTO_MATCH_SETTLED.add(autoAttemptKey);
        });
      AUTO_MATCH_PENDING.set(autoAttemptKey, task);
    }
    void task.finally(() => {
      if (!cancelled) setSettledAttemptKey(autoAttemptKey);
    });
    return () => {
      cancelled = true;
    };
  }, [
    autoAttemptKey,
    needsAutoMatch,
    meta.creator,
    meta.key,
    meta.title,
    track.durationSeconds,
  ]);

  const rawText = record?.syncedLyrics ?? record?.plainLyrics ?? "";
  const parsed = rawText ? parseLrc(rawText) : null;
  const credits = parsed?.credits ?? [];
  const hasHiddenCredits = credits.length > COLLAPSED_CREDITS_LIMIT;
  const visibleCredits = creditsExpanded
    ? credits
    : selectPreviewCredits(credits, COLLAPSED_CREDITS_LIMIT);
  const totalOffsetMs = (record?.offsetMs ?? 0) + (parsed?.offsetMs ?? 0);
  const activeIndex =
    parsed && parsed.synced
      ? findActiveLyricIndex(
          parsed.lines,
          playbackProgress.position,
          totalOffsetMs,
        )
      : -1;

  useEffect(() => {
    if (userScrolling || activeIndex < 0) return;
    const container = scrollContainerRef.current;
    const el = activeRowRef.current;
    if (!container || !el) return;
    cancelScrollRef.current?.();
    const immediate = !hasAutoScrolledRef.current || prefersReducedMotion();
    hasAutoScrolledRef.current = true;
    cancelScrollRef.current = animateCenterScroll(container, el, immediate);
  }, [activeIndex, userScrolling]);

  useEffect(
    () => () => {
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
      cancelScrollRef.current?.();
    },
    [],
  );

  function markManualScroll() {
    cancelScrollRef.current?.();
    cancelScrollRef.current = null;
    setUserScrolling(true);
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      setUserScrolling(false);
    }, 4000);
  }

  async function adjustOffset(nextMs: number) {
    if (!record || !hasLyrics || offsetSaving) return;
    const clamped = Math.max(-30_000, Math.min(30_000, nextMs));
    setOffsetSaving(true);
    const valid = queryScopeGuard(queryClient, "music");
    try {
      await musicLyricsSave({
        key: meta.key,
        syncedLyrics: record.syncedLyrics,
        plainLyrics: record.plainLyrics,
        source: record.source,
        matchedTitle: record.matchedTitle,
        matchedArtist: record.matchedArtist,
        offsetMs: clamped,
      });
      if (valid()) void invalidateLyrics(meta.key);
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setOffsetSaving(false);
    }
  }

  const intent = currentPlaybackIntent(state.status);
  const playLabel = t(playbackLabels[intent]);
  const nextLabel = t({ message: "下一首", comment: "播放下一首歌曲" });
  const controlDisabled = !state.currentId || actions.busy;
  const duration =
    playbackProgress.duration > 0 ? playbackProgress.duration : 0;
  const current =
    duration > 0
      ? Math.min(Math.max(0, playbackProgress.position), duration)
      : 0;
  const progressPercent = duration > 0 ? (current / duration) * 100 : 0;
  const offsetSeconds = ((record?.offsetMs ?? 0) / 1000).toFixed(1);

  return (
    <div className="motion-safe:animate-in motion-safe:fade-in-0 flex min-h-0 flex-1 flex-col overflow-hidden motion-safe:duration-200">
      {/* 顶部曲目栏：点击右侧关闭按钮直接回到封面页 */}
      <div className="border-border/60 flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5 md:px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{meta.title}</p>
          <p className="text-muted-foreground truncate text-xs">
            {meta.creator}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t`匹配歌词`}
                onClick={() => setMatchOpen(true)}
              >
                <Captions aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <Trans>匹配歌词</Trans>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t`返回封面`}
                onClick={onClose}
              >
                <X aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <Trans>返回封面</Trans>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* 中部沉浸歌词滚动区：占满主舞台剩余全部高度 */}
      {lyrics.error ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <InlineErrorBanner
            action={
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void lyrics.refetch()}
              >
                <Trans>重试</Trans>
              </Button>
            }
          >
            {describeError(lyrics.error, t)}
          </InlineErrorBanner>
        </div>
      ) : lyrics.isLoading || autoMatching ? (
        <StateView
          kind="loading"
          className="flex-1"
          title={
            autoMatching ? (
              <Trans>正在自动匹配歌词…</Trans>
            ) : (
              <Trans>正在加载歌词…</Trans>
            )
          }
        />
      ) : hasLyrics && parsed && parsed.lines.length > 0 ? (
        <div
          ref={scrollContainerRef}
          onWheel={markManualScroll}
          onTouchStart={markManualScroll}
          onTouchMove={markManualScroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,black_8%,black_92%,transparent)] px-5 py-16 md:px-10 md:py-24"
        >
          <div className="mx-auto flex max-w-lg flex-col gap-3 text-center">
            {visibleCredits.length > 0 ? (
              <div
                aria-label={t({
                  message: "制作信息",
                  comment: "歌词开头的歌手、作词、作曲等制作人员信息",
                })}
                className="border-border/50 mx-auto mb-3 flex w-full max-w-sm flex-col items-center gap-1 border-b pb-4 text-center"
              >
                {visibleCredits.map((credit, idx) => (
                  <p
                    key={`${credit.raw}-${idx}`}
                    className="text-muted-foreground/75 text-xs leading-relaxed wrap-anywhere"
                  >
                    {credit.label ? (
                      <>
                        <span className="text-muted-foreground/55">
                          {credit.label}
                          {"："}
                        </span>
                        <span>{credit.value}</span>
                      </>
                    ) : (
                      credit.raw
                    )}
                  </p>
                ))}
                {hasHiddenCredits ? (
                  <button
                    type="button"
                    onClick={() => setCreditsExpanded((open) => !open)}
                    className="text-muted-foreground/70 hover:text-foreground focus-visible:ring-ring mt-1 cursor-pointer rounded px-2 py-0.5 text-[11px] transition-colors outline-none focus-visible:ring-2"
                  >
                    {creditsExpanded ? (
                      <Trans>收起</Trans>
                    ) : (
                      <Trans>更多</Trans>
                    )}
                  </button>
                ) : null}
              </div>
            ) : null}
            {parsed.lines.map((line, index) => {
              const isActive = parsed.synced && index === activeIndex;
              const distance =
                parsed.synced && activeIndex >= 0
                  ? Math.abs(index - activeIndex)
                  : 1;
              const canSeek = parsed.synced && line.time !== null;
              if (canSeek) {
                return (
                  <button
                    key={`${line.time}-${index}`}
                    ref={isActive ? activeRowRef : undefined}
                    type="button"
                    onClick={() => {
                      if (line.time === null) return;
                      const target = Math.max(
                        0,
                        line.time - totalOffsetMs / 1000,
                      );
                      if (scrollTimerRef.current !== null) {
                        window.clearTimeout(scrollTimerRef.current);
                        scrollTimerRef.current = null;
                      }
                      setUserScrolling(false);
                      void controlMusic({
                        type: "seek",
                        value: target,
                      }).catch((error) => toast.error(describeError(error, t)));
                    }}
                    className={cn(
                      "focus-visible:ring-ring hover:text-foreground mx-auto max-w-full origin-center cursor-pointer rounded-lg px-3 py-1.5 text-base transition-[transform,opacity,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] outline-none hover:opacity-100 focus-visible:ring-2 motion-reduce:transition-none md:text-lg",
                      isActive
                        ? "text-foreground scale-105 font-semibold opacity-100"
                        : userScrolling
                          ? "text-muted-foreground scale-100 opacity-80"
                          : distance === 1
                            ? "text-muted-foreground scale-100 opacity-65"
                            : "text-muted-foreground scale-[0.97] opacity-40",
                    )}
                  >
                    <span className="block leading-relaxed wrap-anywhere">
                      {line.text}
                    </span>
                    {line.translation ? (
                      <span
                        className={cn(
                          "mt-0.5 block leading-relaxed font-normal wrap-anywhere transition-opacity duration-300 motion-reduce:transition-none",
                          isActive
                            ? "text-muted-foreground text-sm opacity-90"
                            : "text-muted-foreground text-xs opacity-75",
                        )}
                      >
                        {line.translation}
                      </span>
                    ) : null}
                  </button>
                );
              }
              return (
                <p
                  key={index}
                  className="text-muted-foreground px-2 py-0.5 text-sm leading-relaxed wrap-anywhere md:text-base"
                >
                  {line.text}
                </p>
              );
            })}
          </div>
        </div>
      ) : (
        <StateView
          kind="empty"
          className="flex-1"
          icon={<FileText className="size-4" />}
          title={<Trans>暂无歌词</Trans>}
          description={
            record?.source === "none" ? (
              <Trans>
                未能自动匹配到歌词，可手动输入歌名和歌手搜索或导入。
              </Trans>
            ) : (
              <Trans>可手动输入歌名和歌手搜索，或导入本地 .lrc 歌词。</Trans>
            )
          }
          action={
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={() => setMatchOpen(true)}
            >
              <Captions data-icon="inline-start" aria-hidden />
              <Trans>匹配歌词</Trans>
            </Button>
          }
        />
      )}

      {/* 底部极简控制条：仅保留只读进度条 + 偏移微调 + 侧边暂停/下一首，无定时与音量 */}
      <div className="border-border/60 shrink-0 border-t px-4 py-3 pb-[calc(0.75rem+var(--safe-bottom,0px))] md:px-6 md:pb-3">
        <div className="mx-auto flex max-w-lg items-center gap-3.5">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div
              role="progressbar"
              aria-label={t({ message: "播放进度", comment: "音乐歌曲时间轴" })}
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(current)}
              className="bg-muted h-1 w-full overflow-hidden rounded-full"
            >
              <div
                className="bg-primary h-full rounded-full transition-[width] duration-150 motion-reduce:transition-none"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px]">
              <span className="font-mono tabular-nums">
                {timestamp(current)} / {timestamp(duration)}
              </span>
              {hasLyrics && parsed?.synced ? (
                <div className="flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={offsetSaving}
                    aria-label={t`歌词提前 0.5 秒`}
                    title={t`歌词提前 0.5 秒`}
                    onClick={() =>
                      void adjustOffset(
                        (record?.offsetMs ?? 0) - OFFSET_STEP_MS,
                      )
                    }
                  >
                    <Minus aria-hidden />
                  </Button>
                  <button
                    type="button"
                    disabled={offsetSaving || (record?.offsetMs ?? 0) === 0}
                    onClick={() => void adjustOffset(0)}
                    title={t`点击重置时间偏移`}
                    className="hover:text-foreground min-h-9 min-w-10 cursor-pointer rounded px-1.5 text-center font-mono text-xs tabular-nums disabled:cursor-default disabled:opacity-70 md:min-h-0 md:px-0 md:text-[11px]"
                  >
                    {(record?.offsetMs ?? 0) > 0
                      ? `+${offsetSeconds}s`
                      : `${offsetSeconds}s`}
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={offsetSaving}
                    aria-label={t`歌词延后 0.5 秒`}
                    title={t`歌词延后 0.5 秒`}
                    onClick={() =>
                      void adjustOffset(
                        (record?.offsetMs ?? 0) + OFFSET_STEP_MS,
                      )
                    }
                  >
                    <Plus aria-hidden />
                  </Button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="soft"
                  size="icon"
                  className="rounded-full"
                  disabled={controlDisabled}
                  aria-label={playLabel}
                  onClick={() =>
                    void actions.run(() =>
                      controlMusic({
                        type: intent === "pause" ? "pause" : "play",
                      }),
                    )
                  }
                >
                  {state.status === "loading" ? (
                    <Spinner className="size-4" />
                  ) : intent === "pause" ? (
                    <Pause aria-hidden />
                  ) : intent === "retry" || intent === "replay" ? (
                    <RotateCcw aria-hidden />
                  ) : (
                    <Play aria-hidden className="translate-x-px" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{playLabel}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-full"
                  disabled={controlDisabled}
                  aria-label={nextLabel}
                  onClick={() =>
                    void actions.run(() => controlMusic({ type: "next" }))
                  }
                >
                  <SkipForward aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{nextLabel}</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>

      <LyricsMatchDialog
        open={matchOpen}
        onOpenChange={setMatchOpen}
        track={track}
        trackKey={meta.key}
        displayTitle={meta.title}
        displayCreator={meta.creator}
        isCustomRenamed={meta.isCustomRenamed}
        currentLyrics={record}
      />
    </div>
  );
}
