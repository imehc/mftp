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
} from "./download-store";
import FavoriteButton from "./FavoriteButton";
import MusicArtwork from "./MusicArtwork";
import { activateTrack, playbackLabels, trackPlayback } from "./playback";
import PlayingIndicator from "./PlayingIndicator";
import { downloadsQuery } from "./queries";
import { timestamp, trackKey, useMusicSession } from "./session";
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
    estimateSize: () => 72,
    overscan: 6,
    scrollMargin: headerHeight,
    getItemKey: (index) =>
      identity + ":" + index + ":" + trackKey(tracks[index]),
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
              const rowId = entryIds?.[row.index] ?? key;
              const isSelected = selecting && !!selectedIds?.has(rowId);
              const downloaded = findDownload(track, downloads.data);
              const activeDownload = activeDownloads[key];
              const activeDownloadPercent = activeDownload
                ? downloadProgressPercent(activeDownload)
                : null;
              const title = downloaded?.displayName ?? track.title;
              const playback = trackPlayback(snapshot, track);
              const action = t(playbackLabels[playback.intent]);
              const active = playback.current;
              const subtitle =
                showSize && downloaded
                  ? `${track.creator} · ${formatBytes(downloaded.sizeBytes)}`
                  : track.creator;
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
                    transform:
                      "translateY(" + (row.start - headerHeight) + "px)",
                  }}
                  className={cn(
                    "group hover:bg-muted/50 flex min-h-16 items-center gap-2 rounded-lg px-2 py-2",
                    (active || isSelected) && "bg-muted/60",
                  )}
                >
                  <SortableTrack
                    id={rowId}
                    enabled={
                      !selecting && !!reorder && desktop && !isMobilePlatform()
                    }
                  >
                    <button
                      type="button"
                      role={selecting ? "checkbox" : undefined}
                      aria-checked={selecting ? isSelected : undefined}
                      className="focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2"
                      disabled={!selecting && actions.busy}
                      onClick={() => {
                        if (selecting) {
                          onToggleSelect?.(rowId);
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
                      ) : null}
                      <span className="relative size-11 shrink-0">
                        <MusicArtwork url={track.artworkUrl} />
                        {!selecting && (queued || active) ? (
                          <span className="bg-background/85 absolute inset-0 flex items-center justify-center rounded-lg opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                            {playback.active ? (
                              <Pause className="size-4" />
                            ) : playback.loading ? (
                              <Spinner className="size-4" />
                            ) : playback.intent === "retry" ? (
                              <RotateCcw className="size-4" />
                            ) : (
                              <Play className="size-4" />
                            )}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span
                          className={cn(
                            "truncate text-sm font-medium",
                            active && "text-primary",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            {active ? (
                              playback.loading ? (
                                <Spinner className="size-3 shrink-0" />
                              ) : snapshot.status === "playing" ? (
                                <PlayingIndicator />
                              ) : snapshot.status === "error" ? (
                                <RotateCcw
                                  aria-hidden
                                  className="size-3 shrink-0"
                                />
                              ) : null
                            ) : null}
                            <span className="truncate">{title}</span>
                            {activeDownload ? (
                              <span
                                role="status"
                                className="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-xs tabular-nums"
                              >
                                <Spinner className="size-3 shrink-0" />
                                {activeDownloadPercent !== null
                                  ? `${activeDownloadPercent}%`
                                  : null}
                              </span>
                            ) : downloaded && !showSize ? (
                              <span
                                className="text-muted-foreground inline-flex shrink-0 items-center"
                                title={t({
                                  message: "已下载",
                                  comment: "歌曲已下载到应用内的状态标识",
                                })}
                              >
                                <Check
                                  aria-hidden
                                  className="size-3.5 shrink-0"
                                />
                                <span className="sr-only">
                                  {t({
                                    message: "已下载",
                                    comment: "歌曲已下载到应用内的状态标识",
                                  })}
                                </span>
                              </span>
                            ) : null}
                          </span>
                        </span>
                        <span className="text-muted-foreground truncate text-xs">
                          {subtitle}
                        </span>
                      </span>
                    </button>
                    <span className="text-muted-foreground hidden text-xs tabular-nums sm:inline">
                      {timestamp(track.durationSeconds)}
                    </span>
                    {!selecting ? (
                      <>
                        {queued ? (
                          <span className="hidden md:contents">
                            <FavoriteButton track={track} />
                          </span>
                        ) : null}
                        <TrackActions
                          track={track}
                          hideDownloadedAction={hideDownloadedAction}
                          extra={extra?.(track, row.index)}
                        />
                        {rowActions ? (
                          <span className="hidden md:contents">
                            {rowActions(row.index)}
                          </span>
                        ) : null}
                      </>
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
