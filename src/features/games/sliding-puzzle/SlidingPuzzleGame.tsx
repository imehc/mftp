import "./sliding-puzzle.css";

import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { History, Redo2, RotateCcw, Shuffle, Undo2 } from "lucide-react";
import { m } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";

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
import { Separator } from "~/components/ui/separator";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { INDICATOR_SPRING } from "~/lib/motion";
import { useSettingsStore } from "~/store/settings";

import { useGameAudio } from "../engine/audio/use-game-audio";
import { formatGameTime } from "../engine/format-game-time";
import { summarizeCheckpoint } from "../engine/storage/checkpoint-storage";
import { BoardGameHeader } from "../engine/ui/BoardGameHeader";
import { GameHeaderActionsProvider } from "../engine/ui/GameHeaderActions";
import { GameRestoreDialog } from "../engine/ui/GameRestoreDialog";
import { GameResultBar } from "../engine/ui/GameResultBar";
import { GameToolbar, GameToolbarAction } from "../engine/ui/GameToolbar";
import { PuzzleHistorySheet } from "../engine/ui/PuzzleHistorySheet";
import { createPuzzleAudio } from "./audio";
import { getPuzzleSession } from "./session";
import { SlidingPuzzleBoard } from "./SlidingPuzzleBoard";
import { SlidingPuzzleHelp } from "./SlidingPuzzleHelp";
import { PUZZLE_ID, PUZZLE_SIZES, type PuzzleSize } from "./types";

type Confirmation =
  { kind: "new"; size: PuzzleSize } | { kind: "restart" | "discard" };

export default function SlidingPuzzleGame() {
  return (
    <GameHeaderActionsProvider>
      <SlidingPuzzleGameContent />
    </GameHeaderActionsProvider>
  );
}

function SlidingPuzzleGameContent() {
  const { t } = useLingui();
  const store = getPuzzleSession();
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [audio] = useState(createPuzzleAudio);
  const [help, setHelp] = useState(false);
  const [history, setHistory] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const size = state.board.size;
  const actionBlocked =
    help ||
    history ||
    confirm !== null ||
    state.status !== "ready" ||
    state.saved !== null ||
    state.busy;
  const blocked = actionBlocked || menu;
  const disabled = blocked || state.data.completed;
  useGameAudio(audio);

  useEffect(() => {
    void store.load();
    return store.attach();
  }, [store]);
  useEffect(() => {
    store.setEnabled(!blocked);
  }, [store, blocked]);

  const execute = (action: Confirmation) => {
    if (action.kind === "discard") void store.discard();
    else if (action.kind === "restart") store.restart();
    else if (action.kind === "new") store.newGame(action.size);
  };

  const request = (action: Confirmation) => {
    if (state.status !== "ready" || state.saved || state.busy) return;
    if (state.data.started) setConfirm(action);
    else execute(action);
  };

  const playSound = (moved: boolean) => {
    if (moved) audio.play(useSettingsStore.getState().gamesVolume);
  };

  const unlock = () => {
    if (useSettingsStore.getState().gamesVolume > 0) audio.unlock();
  };

  const totalMoves = state.data.offset + state.data.cursor;

  return (
    <main
      data-bottom-inset="scroll"
      className="ui-density-adaptive bg-background text-foreground flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      onPointerDownCapture={unlock}
      onKeyDownCapture={unlock}
    >
      <BoardGameHeader
        title={
          <Trans comment="小游戏名，滑动数字方块填入空位并排序">
            数字华容道
          </Trans>
        }
        variant="puzzle"
        active={false}
        finished={state.data.completed}
        canRestart={false}
        onRestart={() => {}}
        onExit={() => {}}
        onMenuOpenChange={setMenu}
        help={
          <SlidingPuzzleHelp open={help} onOpenChange={setHelp} size={size} />
        }
        extraActions={(closeThen) => (
          <>
            <div className="flex flex-col gap-1.5 px-3 py-1.5 md:px-1.5">
              <span className="text-muted-foreground text-xs font-medium">
                <Trans comment="数字华容道棋盘的行数与列数">棋盘</Trans>
              </span>
              <div
                role="radiogroup"
                aria-label={t({
                  message: "棋盘",
                  comment: "数字华容道棋盘的行数与列数",
                })}
                className="grid grid-cols-3 gap-1"
              >
                {PUZZLE_SIZES.map((value) => {
                  const active = value === size;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={
                        state.status !== "ready" || !!state.saved || state.busy
                      }
                      onClick={() => {
                        if (!active) {
                          closeThen(() =>
                            request({ kind: "new", size: value }),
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
                      {value} × {value}
                    </button>
                  );
                })}
              </div>
            </div>
            <Separator className="my-1" />
            <Button
              variant="ghost"
              density="row"
              disabled={state.status !== "ready" || !!state.saved || state.busy}
              onClick={() => closeThen(() => request({ kind: "restart" }))}
            >
              <RotateCcw data-icon="inline-start" />
              <Trans comment="恢复数字华容道本局最初排列并清零计时计步">
                重新开始本局
              </Trans>
            </Button>
            <Button
              variant="ghost"
              density="row"
              onClick={() => closeThen(() => setHistory(true))}
            >
              <History data-icon="inline-start" />
              <Trans comment="查看数字华容道完成成绩">成绩记录</Trans>
            </Button>
          </>
        )}
      />
      <GameToolbar
        context={
          <div
            role="radiogroup"
            aria-label={t({
              message: "棋盘",
              comment: "数字华容道棋盘的行数与列数",
            })}
            className="border-border/75 bg-muted/50 inline-flex items-center gap-0.5 rounded-md border p-0.5"
          >
            {PUZZLE_SIZES.map((value) => {
              const active = value === size;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={actionBlocked}
                  onClick={() => {
                    if (!active) request({ kind: "new", size: value });
                  }}
                  className={cn(
                    "focus-visible:ring-ring relative isolate cursor-pointer rounded-sm px-2 py-0.5 text-[11px] tabular-nums transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none",
                    active
                      ? "text-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active ? (
                    <m.span
                      layoutId="sliding-puzzle-size-pill"
                      transition={INDICATOR_SPRING}
                      aria-hidden
                      className="bg-background pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-2xs"
                    />
                  ) : null}
                  {value}×{value}
                </button>
              );
            })}
          </div>
        }
        actions={
          <>
            <GameToolbarAction
              icon={Undo2}
              label={t`撤销移动`}
              disabled={
                actionBlocked || state.data.completed || state.data.cursor === 0
              }
              onClick={() => playSound(store.undo())}
            />
            <GameToolbarAction
              secondary
              icon={Redo2}
              label={t`重做移动`}
              disabled={
                actionBlocked ||
                state.data.completed ||
                state.data.cursor === state.data.moves.length
              }
              onClick={() => playSound(store.redo())}
            />
            <GameToolbarAction
              secondary
              icon={Shuffle}
              label={
                state.data.completed
                  ? t`再来一局`
                  : t({
                      message: "打乱",
                      comment: "生成新的有解数字华容道棋盘",
                    })
              }
              disabled={actionBlocked}
              onClick={() => request({ kind: "new", size })}
            />
          </>
        }
        status={
          state.data.completed ? (
            <span className="text-success font-medium">
              <Trans comment="数字华容道全部数字已排列完成">已完成</Trans>
            </span>
          ) : state.status === "loading" ? null : state.data.started ? (
            <Trans comment="数字华容道正在进行的挑战">挑战中</Trans>
          ) : (
            <Trans>移动开始计时</Trans>
          )
        }
        metrics={
          <>
            <span className="font-mono" aria-label={t`有效用时`}>
              {formatGameTime(state.data.elapsedMs)}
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
        description={<Trans>发现上次的数字华容道进度，是否继续？</Trans>}
        summary={state.saved ? summarizeCheckpoint(state.saved) : null}
        busy={state.busy}
        error={state.error ? describeError(state.error, t) : undefined}
        onRestore={store.restore}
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
                  disabled={state.busy}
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

      <div className="sliding-puzzle-workspace app-scroll-safe-end">
        {state.status === "loading" ? (
          <StateView
            kind="loading"
            className="h-full"
            title={<Trans>正在读取进度</Trans>}
          />
        ) : (
          <SlidingPuzzleBoard
            key={state.data.id}
            board={state.board}
            disabled={disabled}
            onMove={(tile) => playSound(store.move(tile))}
          />
        )}
      </div>

      {state.data.completed ? (
        <GameResultBar
          title={<Trans comment="数字华容道全部数字已排列完成">已完成</Trans>}
          tone="win"
          celebrate
          details={
            <>
              {size} × {size} · {formatGameTime(state.data.elapsedMs)} ·{" "}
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
          replayFrom="/games/sliding-puzzle"
          onRematch={() => request({ kind: "new", size })}
        />
      ) : null}

      <PuzzleHistorySheet
        gameId={PUZZLE_ID}
        title={<Trans>数字华容道成绩</Trans>}
        description={<Trans>已完成棋盘的大小、有效用时与步数。</Trans>}
        emptyTitle={<Trans>暂无成绩记录</Trans>}
        emptyDescription={<Trans>完成数字华容道后，成绩会显示在这里。</Trans>}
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
                <Trans>丢弃数字华容道存档？</Trans>
              ) : confirm?.kind === "restart" ? (
                <Trans>重新开始本局？</Trans>
              ) : (
                <Trans>开始新的数字华容道？</Trans>
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "discard" ? (
                <Trans>此操作会删除该游戏的存档，无法继续上次的对局。</Trans>
              ) : confirm?.kind === "restart" ? (
                <Trans>
                  恢复本局最初的打乱排列，用时与步数清零，当前移动记录无法恢复。
                </Trans>
              ) : (
                <Trans>当前棋盘进度和移动记录将被替换，无法恢复。</Trans>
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
