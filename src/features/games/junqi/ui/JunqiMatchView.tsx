import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { FlagIcon, RotateCw, Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import type { LightNoticeMessage } from "~/components/LightNotice";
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

import { useGamesHistoryStore } from "../../engine/storage/history";
import { BoardGameHeader } from "../../engine/ui/BoardGameHeader";
import { GameResultBar } from "../../engine/ui/GameResultBar";
import { GameToolbarAction } from "../../engine/ui/GameToolbar";
import { REASON_LABELS, ResultLabel } from "../labels";
import type { JunqiIntent } from "../online/online-protocol";
import { JunqiStage } from "../render/JunqiStage";
import { canSwap } from "../rules/deployment";
import { viewDestinations } from "../rules/visibility";
import {
  JUNQI_GAME_ID,
  type JunqiHistoryPayload,
  type JunqiMode,
  type Side,
} from "../types";
import type { JunqiView } from "../view-types";
import { JunqiHelp } from "./JunqiHelp";
import { JunqiToolbar } from "./JunqiToolbar";
import { JunqiUndoDialog } from "./JunqiUndoDialog";

export function JunqiMatchView({
  mode,
  onRestart,
  onExit,
  canExitWithoutConfirmation,
  view,
  localSeat,
  interactive,
  onAction,
  recordId,
  notice,
  lightNotice,
  peerName,
  rematchWaiting = false,
  canRecord = true,
  setupOverlay = null,
  setupActive = false,
  undo,
}: {
  mode: JunqiMode;
  view: JunqiView;
  localSeat: Side;
  interactive: boolean;
  onAction(action: JunqiIntent): void;
  onRestart(): void;
  onExit(): void;
  canExitWithoutConfirmation?(): boolean;
  recordId: string;
  notice?: ReactNode;
  lightNotice?: LightNoticeMessage | null;
  peerName?: string;
  rematchWaiting?: boolean;
  canRecord?: boolean;
  setupOverlay?: ReactNode;
  setupActive?: boolean;
  undo?: { enabled: boolean; waiting: boolean; request(): void };
}) {
  const { t } = useLingui();
  const [selection, setSelection] = useState<{
    revision: number;
    index: number;
  } | null>(null);
  const [flippedOverride, setFlippedOverride] = useState<{
    recordId: string;
    value: boolean;
  } | null>(null);
  const flipped =
    !setupActive && flippedOverride?.recordId === recordId
      ? flippedOverride.value
      : localSeat === 1;
  const [confirmConcede, setConfirmConcede] = useState(false);
  const [confirmArrange, setConfirmArrange] = useState(false);
  const [undoRevision, setUndoRevision] = useState<number | null>(null);
  const addRecord = useGamesHistoryStore((store) => store.addRecord);
  const finished = !setupActive && view.phase === "finished",
    deployment = !setupActive && view.phase === "deployment";
  const deploymentBoard = view.board.map((piece) =>
    piece?.face === "known" ? piece : null,
  );
  const selected =
    selection?.revision === view.revision ? selection.index : null;
  const targets =
    selected === null || !interactive
      ? []
      : deployment
        ? view.board.flatMap((_, index) =>
            canSwap(deploymentBoard, selected, index, localSeat) ? [index] : [],
          )
        : viewDestinations(view, selected);
  useEffect(() => {
    if (!finished || !view.reason || !canRecord) return;
    addRecord({
      id: recordId,
      gameId: JUNQI_GAME_ID,
      finishedAt: Date.now(),
      payload: {
        mode: mode.kind,
        winner: view.winner,
        variant: view.variant,
        localSide: view.viewerSide,
        reason: view.reason,
        moves: view.ply,
      } satisfies JunqiHistoryPayload,
    });
  }, [
    addRecord,
    canRecord,
    finished,
    mode.kind,
    recordId,
    view.ply,
    view.reason,
    view.winner,
    view.variant,
    view.viewerSide,
  ]);

  function submit(move: JunqiIntent) {
    if (!interactive) return;
    onAction(move);
    setSelection(null);
  }

  const selectable = interactive
    ? view.board.flatMap((piece, index) =>
        (view.variant === "flip" && piece?.face === "covered") ||
        (piece?.face === "known" &&
          piece.side === view.turnSide &&
          (deployment || viewDestinations(view, index).length > 0))
          ? [index]
          : [],
      )
    : [];

  function selectCell(index: number) {
    if (view.variant === "flip" && view.board[index]?.face === "covered") {
      submit({ type: "flip", at: index });
      return;
    }
    if (selected !== null && targets.includes(index)) {
      submit({ type: deployment ? "swap" : "move", from: selected, to: index });
    } else
      setSelection(
        index !== selected && selectable.includes(index)
          ? { revision: view.revision, index }
          : null,
      );
  }

  return (
    <>
      <BoardGameHeader
        title={<Trans>陆战棋</Trans>}
        active={!setupActive}
        finished={finished}
        canRestart={!setupActive && mode.kind === "ai"}
        onRestart={onRestart}
        onExit={onExit}
        canExitWithoutConfirmation={canExitWithoutConfirmation}
        help={
          <JunqiHelp variant={mode.variant} online={mode.kind === "online"} />
        }
        extraActions={
          setupActive
            ? undefined
            : (closeThen) => (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    density="row"
                    aria-pressed={flipped}
                    onClick={() =>
                      closeThen(() =>
                        setFlippedOverride({ recordId, value: !flipped }),
                      )
                    }
                  >
                    <RotateCw data-icon="inline-start" />
                    <Trans>翻转棋盘</Trans>
                  </Button>
                  {!deployment && !finished && view.turnSide !== null ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      density="row"
                      disabled={!interactive}
                      title={!interactive ? t`轮到你时可以认输` : undefined}
                      onClick={() => closeThen(() => setConfirmConcede(true))}
                    >
                      <FlagIcon data-icon="inline-start" />
                      <Trans>认输</Trans>
                    </Button>
                  ) : null}
                </>
              )
        }
      />
      {notice}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {setupActive ? (
          <div aria-hidden className="h-9 shrink-0" />
        ) : (
          <JunqiToolbar
            actions={
              undo && !deployment && !finished ? (
                <GameToolbarAction
                  icon={Undo2}
                  label={t({
                    message: "悔棋",
                    comment: "联机棋局的操作按钮，向对方申请撤销最近的走棋",
                  })}
                  disabled={!undo.enabled}
                  title={
                    !undo.enabled
                      ? t`需先完成自己的一手棋，并等待当前同步或协商结束。`
                      : undefined
                  }
                  onClick={() =>
                    view.variant === "open"
                      ? undo.request()
                      : setUndoRevision(view.revision)
                  }
                />
              ) : null
            }
            mode={mode}
            state={view}
            localSeat={localSeat}
            peerName={peerName}
            undoWaiting={undo?.waiting}
            interactive={interactive}
            onArrange={() => setConfirmArrange(true)}
            onReady={() => submit({ type: "ready" })}
          />
        )}
        <JunqiStage
          notice={
            setupActive
              ? null
              : (lightNotice ??
                (deployment && interactive
                  ? {
                      id: `junqi-deploy-${recordId}`,
                      message: t`选择两枚己方棋子交换位置`,
                    }
                  : !deployment && !finished && view.lastCombat
                    ? {
                        id: `junqi-combat-${view.ply}-${view.lastCombat}`,
                        message:
                          view.lastCombat === "both"
                            ? t`双方棋子同归于尽`
                            : view.lastCombat === "attacker"
                              ? t`进攻方获胜`
                              : t`防守方获胜`,
                      }
                    : null))
          }
          board={view.board}
          viewOnly={setupActive}
          moveCount={view.ply}
          flipped={flipped}
          interactive={!setupActive && interactive}
          deployment={deployment}
          selectable={setupActive ? [] : selectable}
          selected={setupActive ? null : selected}
          targets={setupActive ? [] : targets}
          lastMove={setupActive ? null : view.lastMove}
          onCell={selectCell}
          onCancel={() => setSelection(null)}
        />
        {setupOverlay}
      </div>
      {finished ? (
        <GameResultBar
          title={
            <ResultLabel
              winner={view.winner}
              localSide={view.viewerSide}
              online={mode.kind === "online"}
            />
          }
          tone={
            view.winner === null
              ? "draw"
              : view.winner === view.viewerSide
                ? "win"
                : "loss"
          }
          details={
            <>
              {view.reason ? <>{t(REASON_LABELS[view.reason])} · </> : null}
              <Plural
                value={{ moveCount: view.ply }}
                one="共 # 手"
                other="共 # 手"
              />
            </>
          }
          celebrate={view.winner !== null && view.winner === view.viewerSide}
          replayRecordId={recordId}
          replayFrom="/games/junqi"
          rematchWaiting={rematchWaiting}
          onRematch={onRestart}
          onExit={onExit}
        />
      ) : null}
      <AlertDialog open={confirmConcede} onOpenChange={setConfirmConcede}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>认输本局？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>认输后对方获胜，本局将结束。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!interactive || finished}
              onClick={() => submit({ type: "concede" })}
            >
              <Trans>认输</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {undo ? (
        <JunqiUndoDialog
          view={view}
          localSeat={localSeat}
          open={undo.enabled && undoRevision === view.revision}
          onOpenChange={(open) => {
            if (!open) setUndoRevision(null);
          }}
          onRequest={undo.request}
        />
      ) : null}
      <AlertDialog open={confirmArrange} onOpenChange={setConfirmArrange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>重新随机布阵？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>将替换当前己方阵型，对方阵型保持不变。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!interactive || !deployment}
              onClick={() =>
                submit({
                  type: "arrange",
                })
              }
            >
              <Trans>随机布阵</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
