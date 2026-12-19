/**
 * 本地对局装配（人机 / 同屏）以及本地与联机共用的对局视图：状态栏、
 * 持久化棋盘舞台与结果条。桌面端开局配置浮窗直接叠在同一棋盘实例上，零闪烁衔接。
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { useSettingsStore } from "~/store/settings";

import { useOptionalMatchSnapshot } from "../engine/match";
import type { OnlineViewProps } from "../engine/online/matchTypes";
import { useGamesHistoryStore } from "../engine/storage/history";
import { BoardMatchLayout } from "../engine/ui/BoardMatchLayout";
import { GameResultBar } from "../engine/ui/GameResultBar";
import { GameThinkingIndicator } from "../engine/ui/GameThinkingIndicator";
import { GameToolbarAction } from "../engine/ui/GameToolbar";
import { useLocalGameSession } from "../engine/use-game-session";
import { playFinishSound, playStoneSound } from "./audio";
import { GomokuStage } from "./GomokuStage";
import { matchResultLabel, seatName } from "./labels";
import { createInitialGomokuState } from "./rules";
import { gomokuSessions } from "./session";
import {
  GOMOKU_GAME_ID,
  type GomokuHistoryPayload,
  type GomokuMode,
  type GomokuSession,
} from "./types";

export type { OnlineViewProps };

const PREVIEW_STATE = createInitialGomokuState();
const PREVIEW_MODE: GomokuMode = { kind: "hotseat" };

export function GomokuMatch({
  mode,
  setupOverlay = null,
  onRematch,
  onExit,
  onFinishedChange,
}: {
  mode: Exclude<GomokuMode, { kind: "online" }> | null;
  setupOverlay?: ReactNode;
  onRematch: () => void;
  onExit: () => void;
  onFinishedChange: (finished: boolean) => void;
}) {
  const volume = useSettingsStore((state) => state.gamesVolume);
  const session = useLocalGameSession(gomokuSessions, ({ resolution }) => {
    playStoneSound(volume);
    if (resolution.state.finished) playFinishSound(volume);
  });
  return (
    <GomokuMatchView
      mode={mode}
      session={session}
      setupOverlay={setupOverlay}
      onRematch={onRematch}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
    />
  );
}

export function GomokuMatchView({
  mode,
  session,
  setupOverlay = null,
  onRematch,
  onExit,
  online,
  onFinishedChange,
}: {
  mode: GomokuMode | null;
  session: GomokuSession | null;
  setupOverlay?: ReactNode;
  onRematch: () => void;
  onExit: () => void;
  online?: OnlineViewProps;
  onFinishedChange: (finished: boolean) => void;
}) {
  const { t } = useLingui();
  const runner = session?.runner ?? null;
  const local = session?.local ?? null;
  const snapshot = useOptionalMatchSnapshot(runner);
  const live = Boolean(mode && runner && snapshot);
  const activeMode = mode ?? PREVIEW_MODE;
  const state = snapshot?.state ?? PREVIEW_STATE;
  const addRecord = useGamesHistoryStore((s) => s.addRecord);
  const recordedIdRef = useRef<string | null>(null);

  const activeIsLocal =
    live &&
    snapshot!.phase === "awaiting-move" &&
    snapshot!.activeSeat !== null &&
    runner!.controllers[snapshot!.activeSeat]?.kind === "local";
  const computerThinking =
    live &&
    snapshot!.phase === "awaiting-move" &&
    snapshot!.activeSeat !== null &&
    runner!.controllers[snapshot!.activeSeat]?.kind === "computer";
  const localSeat =
    activeMode.kind === "online"
      ? (online?.localSeat ?? 0)
      : activeMode.kind === "ai"
        ? activeMode.localSeat
        : 0;
  const undoPlies =
    (activeMode.kind === "ai" || activeMode.kind === "online") &&
    snapshot?.activeSeat === localSeat
      ? 2
      : 1;
  const canUndo =
    live &&
    snapshot!.phase === "awaiting-move" &&
    state.moveCount >= undoPlies &&
    !online?.undoWaiting;

  useEffect(() => {
    onFinishedChange(live && state.finished);
  }, [onFinishedChange, live, state.finished]);

  useEffect(() => {
    if (!live || !state.finished || !runner || !mode || !snapshot) return;
    if (recordedIdRef.current === runner.id) return;
    recordedIdRef.current = runner.id;
    addRecord({
      id: runner.id,
      gameId: GOMOKU_GAME_ID,
      finishedAt: Date.now(),
      payload: {
        mode: mode.kind,
        difficulty: mode.kind === "ai" ? mode.difficulty : undefined,
        winnerSeat: snapshot.winnerSeat,
        moves: state.moveCount,
        localSeat:
          mode.kind === "online"
            ? online?.localSeat
            : mode.kind === "ai"
              ? mode.localSeat
              : undefined,
      } satisfies GomokuHistoryPayload,
    });
  }, [
    addRecord,
    live,
    runner,
    mode,
    online,
    snapshot,
    state.finished,
    state.moveCount,
  ]);

  const seatNameValue = seatName(activeMode, state.turnSeat, online);
  const winnerSeat = snapshot?.winnerSeat ?? null;

  return (
    <>
      <BoardMatchLayout
        setupActive={!live}
        setupOverlay={!live ? setupOverlay : null}
        notice={online?.notice}
        title={
          state.finished ? (
            matchResultLabel(activeMode, winnerSeat, online)
          ) : (
            <Trans>轮到 {seatNameValue}</Trans>
          )
        }
        mode={activeMode}
        localSeat={localSeat}
        activeSeat={snapshot?.activeSeat ?? null}
        finished={state.finished}
        metrics={
          <span>
            <Plural
              value={{
                moveNumber: state.moveCount + (state.finished ? 0 : 1),
              }}
              one="第 # 手"
              other="第 # 手"
            />
          </span>
        }
        activity={
          !state.finished ? (
            online?.undoWaiting ? (
              <Trans>等待对方同意悔棋…</Trans>
            ) : computerThinking ? (
              <GameThinkingIndicator />
            ) : online && snapshot?.activeSeat !== online.localSeat ? (
              <Trans>等待对方落子…</Trans>
            ) : null
          ) : null
        }
        controls={
          <GameToolbarAction
            icon={Undo2}
            label={t`悔棋`}
            disabled={!canUndo}
            onClick={() =>
              online ? online.onRequestUndo(undoPlies) : runner?.undo(undoPlies)
            }
          />
        }
      >
        <GomokuStage
          board={state.board}
          lastMove={state.lastMove}
          winningLine={state.winningLine}
          ghostSeat={state.turnSeat}
          interactive={activeIsLocal && !state.finished}
          onPlay={(move) => {
            if (live) local?.submit(move);
          }}
        />
      </BoardMatchLayout>
      {live && state.finished && runner ? (
        <GameResultBar
          title={matchResultLabel(activeMode, winnerSeat, online)}
          tone={
            winnerSeat === null
              ? "draw"
              : activeMode.kind === "hotseat" || winnerSeat === localSeat
                ? "win"
                : "loss"
          }
          details={
            <Plural
              value={{
                moveCount: state.moveCount,
              }}
              one="共 # 手"
              other="共 # 手"
            />
          }
          celebrate={
            winnerSeat !== null &&
            (activeMode.kind === "hotseat" || winnerSeat === localSeat)
          }
          replayRecordId={runner.id}
          replayFrom="/games/gomoku"
          rematchWaiting={online?.rematchWaiting}
          onRematch={onRematch}
          onExit={onExit}
        />
      ) : null}
    </>
  );
}
