import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";
import { Check, Pause, Play, RotateCcw } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { MusicTrack } from "~/bindings";
import { Spinner } from "~/components/ui/spinner";
import { formatBytes } from "~/lib/format";
import { isMobilePlatform } from "~/lib/platform";
import { useVirtualizerFontSize } from "~/lib/root-font-size";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import {
  downloadProgressPercent,
  findDownload,
  useMusicDownloads,
} from "../downloads/download-store";
import {
  activateTrack,
  playbackLabels,
  trackPlayback,
} from "../player/playback";
import PlayingIndicator from "../player/PlayingIndicator";
import { downloadsQuery } from "../queries";
import { controlMusic, timestamp, trackKey, useMusicSession } from "../session";
import FavoriteButton from "./FavoriteButton";
import MusicArtwork from "./MusicArtwork";
import SortableTrack from "./SortableTrack";
import TrackActions, { type MusicRowAction } from "./TrackActions";
import { useMusicActions } from "./use-music-actions";

export default function TrackList({
  tracks,
  footer,
  header,
  extra,
  identity,
  entryIds,
  queued = false,
  compact = false,
  showSize = false,
  hideDownloadedAction = false,
  selecting = false,
  selectedIds,
  onToggleSelect,
  scrollToIndex = null,
  scrollTrigger = 0,
  reorder,
  rowActions,
}: {
  tracks: MusicTrack[];
  footer?: ReactNode;
  header?: ReactNode;
  extra?: (track: MusicTrack, index: number) => MusicRowAction[];
  queued?: boolean;
  compact?: boolean;
  showSize?: boolean;
  hideDownloadedAction?: boolean;
  selecting?: boolean;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
  scrollToIndex?: number | null;
  scrollTrigger?: number;
  reorder?: (active: string, over: string) => void;
  rowActions?: (index: number) => ReactNode;
  identity: string;
  entryIds?: string[];
}) {
  const { t } = useLingui();
  const parent = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const snapshot = useMusicSession((state) => state.snapshot);
  const downloads = useQuery(downloadsQuery());
  const activeDownloads = useMusicDownloads((state) => state.active);
  const actions = useMusicActions();
  const desktop = useDesktopLayout();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const virtual = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => parent.current,
    estimateSize: () => (compact ? 52 : 56),
    overscan: 8,
    scrollMargin: headerHeight,
    getItemKey: (index) =>
      identity +
      ":" +
      (entryIds?.[index] ?? `${index}:${trackKey(tracks[index])}`),
  });
  useVirtualizerFontSize(virtual);
  useEffect(() => {
    if (
      scrollToIndex === null ||
      scrollToIndex < 0 ||
      scrollToIndex >= tracks.length
    ) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      virtual.scrollToIndex(scrollToIndex, { align: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scrollToIndex, scrollTrigger, tracks.length, virtual]);
  useEffect(() => {
    const element = headerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) =>
      setHeaderHeight(entries[0]?.contentRect.height ?? 0),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const canReorder = !selecting && !!reorder && desktop && !isMobilePlatform();
  const showIndex = !compact && !selecting && !canReorder;

  return (
    <div
      ref={parent}
      className="app-scroll-safe-end min-h-0 flex-auto overflow-auto overscroll-contain"
    >
      <div ref={headerRef}>{header}</div>
      <DndContext
        accessibility={{
          screenReaderInstructions: {
            draggable: t({
              message:
                "按空格开始排序，用方向键移动，再按空格确认，按 Escape 取消。",
              comment: "歌曲队列的键盘排序操作说明",
            }),
          },
          announcements: {
            onDragStart: () =>
              t({
                message: "已开始调整歌曲顺序",
                comment: "开始拖动歌曲后的读屏提示",
              }),
            onDragOver: ({ over }) => {
              const position = over
                ? (entryIds ?? tracks.map(trackKey)).indexOf(String(over.id)) +
                  1
                : 0;
              return position
                ? t({
                    message: `移动到第 ${position} 项`,
                    comment: "拖动排序的位置提示",
                  })
                : t({ message: "当前位置不可放置" });
            },
            onDragEnd: () => t({ message: "排序操作结束" }),
            onDragCancel: () => t({ message: "已取消排序" }),
          },
        }}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id)
            reorder?.(String(active.id), String(over.id));
        }}
      >
        <SortableContext
          items={entryIds ?? tracks.map(trackKey)}
          strategy={verticalListSortingStrategy}
        >
          <div
            style={{
              height: virtual.getTotalSize(),
              position: "relative",
              width: "100%",
            }}
          >
            {virtual.getVirtualItems().map((row) => {
              const track = tracks[row.index];
              const key = trackKey(track);
              const entryId = entryIds?.[row.index];
              const rowId = entryId ?? key;
              const isSelected = selecting && !!selectedIds?.has(rowId);
              const downloaded = findDownload(track, downloads.data);
              const activeDownload = activeDownloads[key];
              const activeDownloadPercent = activeDownload
                ? downloadProgressPercent(activeDownload)
                : null;
              const title = downloaded?.displayName ?? track.title;
              const playback = trackPlayback(snapshot, track);
              // 队列模式下按 entry.id 精确匹配，避免同一首歌多次入队时同时高亮。
              const active =
                queued && entryId
                  ? snapshot.currentId === entryId
                  : playback.current;
              const activePlaying = active && playback.active;
              const activeLoading = active && playback.loading;
              const activeError = active && snapshot.status === "error";
              const action = t(
                playbackLabels[active ? playback.intent : "play"],
              );
              const creator = downloaded?.customCreator ?? track.creator;
              const subtitle =
                showSize && downloaded
                  ? `${creator} · ${formatBytes(downloaded.sizeBytes)}`
                  : creator;

              return (
                <div
                  key={row.key}
                  ref={virtual.measureElement}
                  data-index={row.index}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${row.start - headerHeight}px)`,
                  }}
                  className={cn(
                    "group/row border-border/55 relative flex items-center border-b px-3 transition-colors motion-reduce:transition-none md:px-4",
                    compact ? "min-h-13 py-1.5" : "min-h-14 py-2",
                    active
                      ? "bg-accent/70"
                      : isSelected
                        ? "bg-primary/8"
                        : "hover:bg-accent/45",
                  )}
                >
                  {active ? (
                    <span
                      aria-hidden
                      className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
                    />
                  ) : null}

                  <SortableTrack id={rowId} enabled={canReorder}>
                    <button
                      type="button"
                      role={selecting ? "checkbox" : undefined}
                      aria-checked={selecting ? isSelected : undefined}
                      className="group/play focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2"
                      disabled={!selecting && actions.busy}
                      onClick={() => {
                        if (selecting) {
                          onToggleSelect?.(rowId);
                        } else if (queued && entryId && !active) {
                          void actions.run(() =>
                            controlMusic({ type: "jump", value: entryId }),
                          );
                        } else {
                          void actions.run(() => activateTrack(track));
                        }
                      }}
                      aria-label={
                        selecting
                          ? title
                          : t({
                              message: `${action}：${title}`,
                              comment:
                                "歌曲行的读屏名称，action 是当前可执行的播放动作，title 是歌名",
                            })
                      }
                      aria-current={!selecting && active ? "true" : undefined}
                    >
                      {selecting ? (
                        <span
                          aria-hidden
                          className={cn(
                            "border-input flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                            isSelected &&
                              "border-primary bg-primary text-primary-foreground",
                          )}
                        >
                          {isSelected ? <Check className="size-3.5" /> : null}
                        </span>
                      ) : showIndex ? (
                        <span className="text-muted-foreground hidden w-6 shrink-0 items-center justify-center font-mono text-xs tabular-nums sm:flex">
                          {activeLoading ? (
                            <Spinner className="text-primary size-3.5" />
                          ) : activePlaying ? (
                            <span className="text-primary">
                              <PlayingIndicator />
                            </span>
                          ) : activeError ? (
                            <RotateCcw
                              aria-hidden
                              className="text-destructive size-3.5"
                            />
                          ) : (
                            row.index + 1
                          )}
                        </span>
                      ) : null}

                      <span
                        className={cn(
                          "relative shrink-0",
                          compact ? "size-9" : "size-10",
                        )}
                      >
                        <MusicArtwork
                          url={track.artworkUrl}
                          customKey={key}
                          hasCustomArtwork={downloaded?.hasCustomArtwork}
                          customRevision={downloaded?.updatedAt}
                          className="rounded-md"
                        />
                        {!selecting ? (
                          <span
                            className={cn(
                              "bg-background/85 absolute inset-0 flex items-center justify-center rounded-md transition-opacity motion-reduce:transition-none",
                              activePlaying || activeLoading
                                ? "opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100 sm:group-focus-visible/play:opacity-100"
                                : "opacity-0 group-hover/row:opacity-100 group-focus-visible/play:opacity-100",
                            )}
                          >
                            {activePlaying ? (
                              <Pause className="size-4" />
                            ) : activeLoading ? (
                              <Spinner className="size-4" />
                            ) : activeError ? (
                              <RotateCcw className="size-4" />
                            ) : (
                              <Play className="size-4" />
                            )}
                          </span>
                        ) : null}
                      </span>

                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span
                          className={cn(
                            "flex min-w-0 items-center gap-1.5 text-sm font-medium",
                            active && "text-primary",
                          )}
                        >
                          {active && !showIndex ? (
                            activeLoading ? (
                              <Spinner className="size-3 shrink-0" />
                            ) : activePlaying ? (
                              <PlayingIndicator />
                            ) : activeError ? (
                              <RotateCcw
                                aria-hidden
                                className="text-destructive size-3 shrink-0"
                              />
                            ) : null
                          ) : null}
                          <span className="truncate">{title}</span>
                          {activeDownload ? (
                            <span
                              role="status"
                              className="text-primary inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums"
                            >
                              <Spinner className="size-3 shrink-0" />
                              {activeDownloadPercent !== null
                                ? `${activeDownloadPercent}%`
                                : null}
                            </span>
                          ) : downloaded && !showSize ? (
                            <span
                              className="text-muted-foreground/80 inline-flex shrink-0 items-center"
                              title={t({
                                message: "已下载",
                                comment: "歌曲已下载到应用内的状态标识",
                              })}
                            >
                              <Check aria-hidden className="size-3 shrink-0" />
                              <span className="sr-only">
                                {t({
                                  message: "已下载",
                                  comment: "歌曲已下载到应用内的状态标识",
                                })}
                              </span>
                            </span>
                          ) : null}
                        </span>
                        <span className="text-muted-foreground truncate text-xs">
                          {subtitle}
                        </span>
                      </span>
                    </button>

                    {/* 右侧时长在桌面悬停/聚焦/菜单打开时让位给零占位浮层操作胶囊，绝不提前截断标题。 */}
                    <span
                      className={cn(
                        "text-muted-foreground hidden shrink-0 font-mono text-xs tabular-nums transition-opacity motion-reduce:transition-none sm:inline",
                        !selecting &&
                          "md:group-focus-within/row:opacity-0 md:group-hover/row:opacity-0 md:group-has-data-[state=open]/row:opacity-0",
                      )}
                    >
                      {timestamp(track.durationSeconds)}
                    </span>

                    {!selecting ? (
                      desktop ? (
                        <div className="bg-background/95 ring-border/70 pointer-events-none absolute top-1/2 right-3 z-10 flex -translate-y-1/2 items-center gap-0.5 rounded-md px-0.5 py-0.5 opacity-0 shadow-xs ring-1 backdrop-blur-xs transition-opacity group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-has-data-[state=open]/row:pointer-events-auto group-has-data-[state=open]/row:opacity-100 motion-reduce:transition-none pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:translate-y-0 pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:shadow-none pointer-coarse:ring-0">
                          <FavoriteButton track={track} size="icon-sm" />
                          <TrackActions
                            track={track}
                            triggerSize="icon-sm"
                            hideDownloadedAction={hideDownloadedAction}
                            extra={extra?.(track, row.index)}
                          />
                          {rowActions ? rowActions(row.index) : null}
                        </div>
                      ) : (
                        <TrackActions
                          track={track}
                          hideDownloadedAction={hideDownloadedAction}
                          extra={extra?.(track, row.index)}
                        />
                      )
                    ) : null}
                  </SortableTrack>
                </div>
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
      {footer}
    </div>
  );
}
