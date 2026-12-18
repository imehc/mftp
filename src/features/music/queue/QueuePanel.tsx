import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ListChecks,
  LocateFixed,
  PanelRightClose,
  Trash2,
  X,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { Button } from "~/components/ui/button";
import { SheetClose, SheetTitle } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

import { PlayModeButton } from "../player/PlayerControls";
import { controlMusic, useMusicSession } from "../session";
import MusicConfirm from "../tracks/MusicConfirm";
import { MusicEmpty } from "../tracks/MusicNotice";
import { useMusicActions } from "../tracks/use-music-actions";
import { useMusicBatch } from "../tracks/use-music-batch";
import { useTrackSelection } from "../tracks/use-track-selection";

const TrackList = lazy(() => import("../tracks/TrackList"));

export default function QueuePanel({
  inSheet = false,
  sheetSide = "bottom",
  onCloseDock,
}: {
  inSheet?: boolean;
  sheetSide?: "right" | "bottom";
  onCloseDock?: () => void;
}) {
  const { t } = useLingui();
  const state = useMusicSession((store) => store.snapshot);
  const actions = useMusicActions();
  const [clear, setClear] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [locateTick, setLocateTick] = useState(1);
  const Title = inSheet ? SheetTitle : "h2";
  const queueTracks = state.queue.map((entry) => entry.track);
  const queueIds = state.queue.map((entry) => entry.id);
  const currentIndex = state.currentId
    ? state.queue.findIndex((entry) => entry.id === state.currentId)
    : -1;
  const selection = useTrackSelection(queueIds, "queue");
  const batch = useMusicBatch({
    tracks: queueTracks,
    itemIds: queueIds,
    selection,
    scope: "queue",
  });

  function move(index: number, offset: number) {
    const ids = state.queue.map((entry) => entry.id);
    const target = index + offset;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void actions.run(() => controlMusic({ type: "reorder", value: ids }));
  }

  const locateLabel = t({
    message: "定位到当前播放",
    comment: "在长播放队列中滚动定位到正在播放的歌曲",
  });
  const selectLabel = t({
    message: "多选",
    comment: "进入歌曲多选模式进行批量操作",
  });
  const clearLabel = t({
    message: "清空队列",
    comment: "停止音乐并删除所有队列条目",
  });
  const closeLabel = t({
    message: "关闭播放队列",
    comment: "收起播放队列底部弹层",
  });

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {inSheet && sheetSide === "bottom" ? (
        <div className="flex shrink-0 justify-center pt-2 pb-1">
          <span aria-hidden className="bg-border h-1 w-9 rounded-full" />
        </div>
      ) : null}

      <div className="border-border/80 flex min-h-11 shrink-0 items-center justify-between gap-1.5 border-b px-3.5 py-1 md:py-0">
        <div className="flex min-w-0 items-baseline gap-2">
          <Title className="truncate text-xs font-semibold">
            <Trans>播放队列</Trans>
          </Title>
          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
            {currentIndex >= 0
              ? `${currentIndex + 1} / ${state.queue.length}`
              : state.queue.length}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <PlayModeButton size="icon-sm" />
          {currentIndex >= 0 ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={locateLabel}
                  onClick={() => setLocateTick((tick) => tick + 1)}
                >
                  <LocateFixed aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{locateLabel}</TooltipContent>
            </Tooltip>
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={
                  !state.queue.length || actions.busy || selection.selecting
                }
                aria-label={selectLabel}
                onClick={selection.enter}
              >
                <ListChecks aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{selectLabel}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={!state.queue.length || actions.busy}
                aria-label={clearLabel}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => setClear(true)}
              >
                <Trash2 aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{clearLabel}</TooltipContent>
          </Tooltip>
          {onCloseDock ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={closeLabel}
                  onClick={onCloseDock}
                >
                  <PanelRightClose aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{closeLabel}</TooltipContent>
            </Tooltip>
          ) : inSheet ? (
            <SheetClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={closeLabel}
                title={closeLabel}
              >
                {sheetSide === "bottom" ? (
                  <ChevronDown aria-hidden />
                ) : (
                  <X aria-hidden />
                )}
              </Button>
            </SheetClose>
          ) : null}
        </div>
      </div>

      {selection.selecting ? batch.header : null}

      {state.queue.length ? (
        <>
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <Spinner />
              </div>
            }
          >
            <TrackList
              identity="queue"
              entryIds={queueIds}
              tracks={queueTracks}
              queued
              compact
              scrollToIndex={currentIndex >= 0 ? currentIndex : null}
              scrollTrigger={locateTick}
              selecting={selection.selecting}
              selectedIds={selection.selectedIds}
              onToggleSelect={selection.toggle}
              reorder={(active, over) => {
                const ids = state.queue.map((entry) => entry.id);
                const from = ids.indexOf(active),
                  to = ids.indexOf(over);
                if (from < 0 || to < 0) return;
                ids.splice(to, 0, ...ids.splice(from, 1));
                void actions.run(() =>
                  controlMusic({ type: "reorder", value: ids }),
                );
              }}
              rowActions={(index) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={actions.busy}
                  aria-label={t({ message: "移出队列" })}
                  title={t({ message: "移出队列" })}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setRemoveId(state.queue[index].id)}
                >
                  <X aria-hidden />
                </Button>
              )}
              extra={(_track, index) => [
                {
                  label: t({ message: "上移" }),
                  icon: ArrowUp,
                  disabled: actions.busy || index === 0,
                  run: () => move(index, -1),
                },
                {
                  label: t({ message: "下移" }),
                  icon: ArrowDown,
                  disabled: actions.busy || index === state.queue.length - 1,
                  run: () => move(index, 1),
                },
                {
                  label: t({ message: "移出队列" }),
                  icon: X,
                  destructive: true,
                  disabled: actions.busy,
                  run: () => setRemoveId(state.queue[index].id),
                },
              ]}
            />
          </Suspense>
          {batch.dock}
        </>
      ) : (
        <div
          className={cn(
            "app-scroll-safe-end flex flex-1 items-center justify-center",
          )}
        >
          <MusicEmpty local kind="queue" />
        </div>
      )}

      {batch.dialogs}
      <MusicConfirm
        open={removeId !== null}
        title={<Trans>移出队列</Trans>}
        busy={actions.busy}
        onClose={() => setRemoveId(null)}
        onConfirm={() => {
          if (removeId)
            void actions
              .run(() => controlMusic({ type: "remove", value: removeId }))
              .then((ok) => {
                if (ok) setRemoveId(null);
              });
        }}
      >
        <Trans>将移除此队列条目，正在播放的条目移除后会切换到下一首。</Trans>
      </MusicConfirm>
      <MusicConfirm
        open={clear}
        title={<Trans>清空队列</Trans>}
        busy={actions.busy}
        onClose={() => setClear(false)}
        onConfirm={() =>
          void actions
            .run(() => controlMusic({ type: "clear" }))
            .then((success) => {
              if (success) setClear(false);
            })
        }
      >
        <Trans>将停止当前播放并移除全部队列条目，收藏和歌单会保留。</Trans>
      </MusicConfirm>
    </div>
  );
}
