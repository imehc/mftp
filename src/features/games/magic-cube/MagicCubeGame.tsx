import "./magic-cube.css";

import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Eye,
  History,
  Redo2,
  RotateCcw,
  Scan,
  Shuffle,
  SlidersHorizontal,
  Tags,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { Separator } from "~/components/ui/separator";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { describeError, frontendError } from "~/lib/errors";
import { useMediaQuery } from "~/lib/use-media-query";
import { useSettingsStore } from "~/store/settings";

import { useGameAudio } from "../engine/audio/use-game-audio";
import { formatGameTime } from "../engine/format-game-time";
import { summarizeCheckpoint } from "../engine/storage/checkpoint-storage";
import { useGameSetup } from "../engine/storage/setup-preferences";
import { BoardGameHeader } from "../engine/ui/BoardGameHeader";
import { GameHeaderActionsProvider } from "../engine/ui/GameHeaderActions";
import { GameRestoreDialog } from "../engine/ui/GameRestoreDialog";
import { GameResultBar } from "../engine/ui/GameResultBar";
import { GameToolbar, GameToolbarAction } from "../engine/ui/GameToolbar";
import { PuzzleHistorySheet } from "../engine/ui/PuzzleHistorySheet";
import { createCubeAudio } from "./audio";
import { type CubeSelection, faceMove, selectionForMove } from "./engine";
import { CubeOutlineControl, MagicCubeControls } from "./MagicCubeControls";
import { MagicCubeHelp } from "./MagicCubeHelp";
import { type CubeStageHandle, MagicCubeStage } from "./render/MagicCubeStage";
import { getCubeSession } from "./session";
import { type CubeOrder, ORDERS } from "./types";

type Confirmation =
  | { kind: "reset" | "scramble" | "order"; order: CubeOrder }
  | { kind: "discard" };

export default function MagicCubeGame() {
  return (
    <GameHeaderActionsProvider>
      <MagicCubeGameContent />
    </GameHeaderActionsProvider>
  );
}

function MagicCubeGameContent() {
  const { t } = useLingui();
  const store = getCubeSession();
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [audio] = useState(createCubeAudio);
  const stage = useRef<CubeStageHandle>(null);
  const [ready, setReady] = useState(false);
  const [renderError, setRenderError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [help, setHelp] = useState(false);
  const [history, setHistory] = useState(false);
  const [controls, setControls] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [observe, setObserve] = useState(false);
  const [labels, setLabels] = useState(false);
  const [{ showOutline = true }, updateSetup] = useGameSetup("magic-cube");
  const [{ face, depth }, setSelection] = useState<CubeSelection>(() => {
    const last = state.data.moves[state.data.cursor - 1];
    return last
      ? selectionForMove(last, state.cube.order)
      : { face: "R", depth: 1 };
  });
  const [interacting, setInteracting] = useState(false);
  const short = useMediaQuery("(max-height: 32rem)");
  const order = state.cube.order;
  const selectedDepth = Math.min(depth, order);
  const actionBlocked =
    help ||
    history ||
    confirm !== null ||
    !ready ||
    renderError ||
    state.status !== "ready" ||
    state.saved !== null;
  const blocked = actionBlocked || menu;
  const disabled = blocked || state.busy || state.data.completed;
  useGameAudio(audio);

  useEffect(() => {
    void store.load();
    return store.attach(async (move, target) => {
      setSelection((current) => selectionForMove(move, target.order, current));
      audio.play(useSettingsStore.getState().gamesVolume);
      await stage.current?.play(move, target);
    });
  }, [store, audio]);

  useEffect(() => {
    store.setEnabled(!blocked);
  }, [store, blocked]);

  const execute = (action: Confirmation) => {
    if (action.kind === "discard") {
      void store.discard();
      return;
    }
    setReady(false);
    setSelection({ face, depth: 1 });
    setRenderError(false);
    store.newCube(action.order, action.kind === "scramble");
  };

  const requestNew = (action: Confirmation) => {
    if (state.status !== "ready" || state.saved) return;
    if (state.data.started || state.data.challenge) setConfirm(action);
    else execute(action);
  };

  const precision = (
    <MagicCubeControls
      order={order}
      face={face}
      depth={selectedDepth}
      onFace={(next) => setSelection({ face: next, depth: selectedDepth })}
      onDepth={(next) => setSelection({ face, depth: next })}
      onTurn={store.turn}
      disabled={disabled}
    />
  );
  const selection = showOutline
    ? faceMove(face, selectedDepth, true, order)
    : null;

  const retryRender = () => {
    setRenderError(false);
    setReady(false);
    setRetry((value) => value + 1);
  };

  const unlock = () => {
    if (useSettingsStore.getState().gamesVolume > 0) audio.unlock();
  };

  const totalMoves = state.data.offset + state.data.cursor;

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 flex-col overflow-hidden"
      onPointerDownCapture={unlock}
      onKeyDownCapture={unlock}
    >
      <BoardGameHeader
        title={
          <Trans comment="小游戏名称，指可转动的多阶立方体谜题">魔方</Trans>
        }
        variant="puzzle"
        active={false}
        finished={state.data.completed}
        canRestart={false}
        onRestart={() => {}}
        onExit={() => {}}
        onMenuOpenChange={setMenu}
        help={<MagicCubeHelp open={help} onOpenChange={setHelp} />}
        extraActions={(closeThen) => (
          <>
            <div className="flex flex-col gap-1.5 px-3 py-1.5 md:px-1.5">
              <span className="text-muted-foreground text-xs font-medium">
                <Trans comment="魔方每条边的小块数量，例如二阶、三阶">
                  阶数
                </Trans>
              </span>
              <div
                role="radiogroup"
                aria-label={t({
                  message: "阶数",
                  comment: "魔方每条边的小块数量，例如二阶、三阶",
                })}
                className="grid grid-cols-3 gap-1"
              >
                {ORDERS.map((value) => {
                  const active = value === order;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={state.status !== "ready" || !!state.saved}
                      onClick={() => {
                        if (!active) {
                          closeThen(() =>
                            requestNew({ kind: "order", order: value }),
                          );
                        }
                      }}
                      className={cn(
                        "focus-visible:ring-ring flex min-h-10 cursor-pointer items-center justify-center rounded-md border px-2 text-xs tabular-nums transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none md:min-h-8",
                        active
                          ? "border-primary/35 bg-accent-soft text-primary font-medium"
                          : "border-border/75 bg-muted/35 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t({
                        message: `${value} 阶`,
                        comment: "魔方阶数，value 为每边小块数量",
                      })}
                    </button>
                  );
                })}
              </div>
            </div>
            <Separator className="my-1" />
            <Button
              variant="ghost"
              density="row"
              aria-pressed={observe}
              className="aria-pressed:bg-accent-soft aria-pressed:text-primary"
              onClick={() => setObserve(!observe)}
            >
              <Eye data-icon="inline-start" />
              <Trans>观察模式</Trans>
            </Button>
            <Button
              variant="ghost"
              density="row"
              className="magic-cube-controls-trigger"
              onClick={() => closeThen(() => setControls(true))}
            >
              <SlidersHorizontal data-icon="inline-start" />
              <Trans>精确转动</Trans>
            </Button>
            <Button
              variant="ghost"
              density="row"
              aria-pressed={labels}
              onClick={() => setLabels(!labels)}
            >
              <Tags data-icon="inline-start" />
              {labels ? <Trans>隐藏面标识</Trans> : <Trans>显示面标识</Trans>}
            </Button>
            <CubeOutlineControl
              checked={showOutline}
              onCheckedChange={(showOutline) => updateSetup({ showOutline })}
            />
            <Button
              variant="ghost"
              density="row"
              onClick={() => closeThen(() => stage.current?.resetCamera())}
            >
              <Scan data-icon="inline-start" />
              <Trans>重置视角</Trans>
            </Button>
            <Separator className="my-1" />
            <Button
              variant="ghost"
              density="row"
              onClick={() => closeThen(() => setHistory(true))}
            >
              <History data-icon="inline-start" />
              <Trans>挑战记录</Trans>
            </Button>
            <Button
              variant="ghost"
              density="row"
              disabled={state.status !== "ready" || !!state.saved}
              onClick={() =>
                closeThen(() => requestNew({ kind: "reset", order }))
              }
            >
              <RotateCcw data-icon="inline-start" />
              <Trans>重置魔方</Trans>
            </Button>
          </>
        )}
      />
      <GameToolbar
        context={
          <span className="bg-muted/55 text-foreground/85 rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums">
            <Trans comment="魔方阶数，order 是每条边的小块数量">
              {order} 阶魔方
            </Trans>
          </span>
        }
        actions={
          <>
            <GameToolbarAction
              icon={Undo2}
              label={t`撤销转动`}
              disabled={
                actionBlocked ||
                state.busy ||
                state.data.completed ||
                state.data.cursor === 0
              }
              onClick={store.undo}
            />
            <GameToolbarAction
              secondary
              icon={Redo2}
              label={t`重做转动`}
              disabled={
                actionBlocked ||
                state.busy ||
                state.data.completed ||
                state.data.cursor === state.data.moves.length
              }
              onClick={store.redo}
            />
            <GameToolbarAction
              secondary
              icon={Shuffle}
              label={
                state.data.completed
                  ? t`再来一局`
                  : t({
                      message: "打乱",
                      comment: "用合法转动打乱魔方并开始新挑战",
                    })
              }
              disabled={actionBlocked || state.busy}
              onClick={() => requestNew({ kind: "scramble", order })}
            />
          </>
        }
        status={
          state.data.completed ? (
            <span className="text-success font-medium">
              <Trans>已还原</Trans>
            </span>
          ) : state.data.challenge ? (
            state.data.started ? (
              <Trans>挑战中</Trans>
            ) : (
              <Trans>转动开始计时</Trans>
            )
          ) : (
            <Trans comment="魔方未开始计时挑战，可自由操作">自由练习</Trans>
          )
        }
        metrics={
          <>
            <span className="font-mono" aria-label={t`有效用时`}>
              {formatGameTime(state.elapsedMs)}
            </span>
            <span>
              <Plural value={totalMoves} other="# 步" />
            </span>
          </>
        }
        details={state.data.assisted ? <Trans>使用过撤销</Trans> : null}
      />

      <GameRestoreDialog
        open={Boolean(state.saved)}
        description={<Trans>发现上次的魔方进度，是否继续？</Trans>}
        summary={state.saved ? summarizeCheckpoint(state.saved) : null}
        busy={state.busy}
        error={state.error ? describeError(state.error, t) : undefined}
        onRestore={() => {
          setReady(false);
          const saved = state.saved;
          if (saved && saved.cursor > 0)
            setSelection(
              selectionForMove(saved.moves[saved.cursor - 1], saved.base.order),
            );
          store.restore();
        }}
        onDiscard={() => void store.discard()}
      />

      {state.error && !state.saved && (
        <div className="shrink-0 px-3 pt-2 md:px-4">
          <InlineErrorBanner
            action={
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    if (state.error?.code === "games:checkpoint_delete")
                      void store.discard();
                    else if (state.status === "error") void store.load();
                    else store.save();
                  }}
                >
                  <Trans>重试</Trans>
                </Button>
                {state.status === "error" && (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={state.busy}
                    onClick={() => setConfirm({ kind: "discard" })}
                  >
                    <Trans>丢弃存档</Trans>
                  </Button>
                )}
              </div>
            }
          >
            {describeError(state.error, t)}
          </InlineErrorBanner>
        </div>
      )}

      <div
        className="magic-cube-workspace app-scroll-safe-end"
        data-interacting={interacting}
      >
        <div className="magic-cube-stage">
          <div className="absolute top-3 left-3 z-10">
            <Button
              className="magic-cube-scroll-toggle"
              size="sm"
              variant="outline"
              aria-pressed={interacting}
              onClick={() => setInteracting(!interacting)}
            >
              {interacting ? (
                <Trans>退出画布操作</Trans>
              ) : (
                <Trans>操作魔方</Trans>
              )}
            </Button>
          </div>
          {!renderError && (
            <MagicCubeStage
              key={`${state.data.id}-${retry}`}
              ref={stage}
              cube={state.cube}
              busy={state.busy}
              enabled={!blocked && !controls && (!short || interacting)}
              observe={observe || state.data.completed}
              labels={labels || controls}
              selection={selection}
              onTurn={store.turn}
              onReady={() => setReady(true)}
              onError={() => setRenderError(true)}
            />
          )}
          {(!ready || state.status === "loading") && !renderError && (
            <StateView
              kind="loading"
              className="pointer-events-none absolute inset-0"
              title={<Trans>正在准备魔方…</Trans>}
            />
          )}
          {renderError && (
            <StateView
              kind="error"
              className="absolute inset-0"
              icon={<TriangleAlert className="size-4" />}
              title={describeError(
                frontendError(
                  "magic-cube:render",
                  "Cube WebGL rendering unavailable",
                ),
                t,
              )}
              action={
                <Button variant="soft" size="sm" onClick={retryRender}>
                  <Trans>重新加载画布</Trans>
                </Button>
              }
            />
          )}
        </div>
        <aside className="magic-cube-side app-scroll-safe-end">
          <h2 className="text-sm font-medium">
            <Trans>精确转动</Trans>
          </h2>
          {precision}
        </aside>
      </div>

      {state.data.completed && !state.busy ? (
        <GameResultBar
          title={<Trans>已还原</Trans>}
          tone="win"
          celebrate
          details={
            <>
              <Trans>{order} 阶</Trans> · {formatGameTime(state.elapsedMs)} ·{" "}
              <Plural value={totalMoves} other="# 步" />
              {state.data.assisted ? (
                <>
                  {" "}
                  · <Trans>使用过撤销</Trans>
                </>
              ) : null}
            </>
          }
          replayRecordId={state.data.id}
          replayFrom="/games/magic-cube"
          onRematch={() => requestNew({ kind: "scramble", order })}
        />
      ) : null}

      <Dialog open={controls} onOpenChange={setControls}>
        <DialogLayoutContent
          placement="responsive-sheet"
          showCloseButton={false}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>精确转动</Trans>
            </DialogTitle>
            <DialogDescription>
              <Trans>选择面和层，再转动选中层。</Trans>
            </DialogDescription>
          </DialogLayoutHeader>
          <DialogLayoutBody>{precision}</DialogLayoutBody>
        </DialogLayoutContent>
      </Dialog>

      <PuzzleHistorySheet
        gameId="magic-cube"
        title={<Trans>魔方挑战记录</Trans>}
        description={<Trans>已完成挑战的阶数、有效用时和步数。</Trans>}
        emptyTitle={<Trans>暂无挑战记录</Trans>}
        emptyDescription={
          <Trans>打乱魔方并完成还原后，成绩会显示在这里。</Trans>
        }
        open={history}
        onOpenChange={setHistory}
      />

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "discard" ? (
                <Trans>丢弃魔方存档？</Trans>
              ) : confirm?.kind === "order" ? (
                <Trans>切换魔方阶数？</Trans>
              ) : confirm?.kind === "scramble" ? (
                <Trans>重新打乱魔方？</Trans>
              ) : (
                <Trans>重置魔方？</Trans>
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "discard" ? (
                <Trans>此操作会删除该游戏的存档，无法继续上次的对局。</Trans>
              ) : (
                <Trans>当前魔方进度和撤销记录将被替换，无法恢复。</Trans>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const action = confirm;
                setConfirm(null);
                if (action) execute(action);
              }}
            >
              <Trans>确认</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
