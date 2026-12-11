import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ListChecks,
  LocateFixed,
  Trash2,
  X,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { Button } from "~/components/ui/button";
import { SheetClose, SheetTitle } from "~/components/ui/sheet";
import { Spinner } from "~/components/ui/spinner";

import MusicConfirm from "./MusicConfirm";
import { MusicEmpty } from "./MusicNotice";
import { controlMusic, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";
import { useMusicBatch } from "./use-music-batch";
import { useTrackSelection } from "./use-track-selection";

const TrackList = lazy(() => import("./TrackList"));

export default function QueuePanel({ inSheet = false }: { inSheet?: boolean }) {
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

  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-auto flex-col gap-2",
        inSheet && "px-3 pt-2",
      )}
    >
      <div className="flex shrink-0 items-center gap-2">
        {inSheet ? (
          <SheetClose asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t({
                message: "关闭播放队列",
                comment: "收起播放队列底部弹层",
              })}
            >
              <ChevronDown />
            </Button>
          </SheetClose>
        ) : null}
        <Title
          className={cn(
            "min-w-0 flex-1 text-sm font-medium",
            inSheet && "text-center",
          )}
        >
          <Trans>播放队列</Trans>
          <span className="text-muted-foreground ml-2 text-xs tabular-nums">
            {state.queue.length}
          </span>
        </Title>
        {currentIndex >= 0 ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t({
              message: "定位到当前播放",
              comment: "在长播放队列中滚动定位到正在播放的歌曲",
            })}
            onClick={() => setLocateTick((tick) => tick + 1)}
          >
            <LocateFixed />
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!state.queue.length || actions.busy || selection.selecting}
          aria-label={t({
            message: "多选",
            comment: "进入歌曲多选模式进行批量操作",
          })}
          onClick={selection.enter}
        >
          <ListChecks />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!state.queue.length || actions.busy}
          aria-label={t({
            message: "清空队列",
            comment: "停止音乐并删除所有队列条目",
          })}
          onClick={() => setClear(true)}
        >
          <Trash2 />
        </Button>
      </div>
      {selection.selecting ? batch.header : null}
      {state.queue.length ? (
        <>
          <Suspense fallback={<Spinner className="mx-auto" />}>
            <TrackList
              identity="queue"
              entryIds={queueIds}
              tracks={queueTracks}
              queued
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
                  variant="ghost"
                  size="icon-sm"
                  disabled={actions.busy}
                  aria-label={t({ message: "移出队列" })}
                  onClick={() => setRemoveId(state.queue[index].id)}
                >
                  <X />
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
        <div className="app-scroll-safe-end flex flex-1">
          <MusicEmpty local />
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
