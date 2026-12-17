import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { RotateCw, Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { useSettingsStore } from "~/store/settings";

import { useOptionalMatchSnapshot } from "../engine/match";
import type { OnlineViewProps as XiangqiOnlineViewProps } from "../engine/online/matchTypes";
import { useGamesHistoryStore } from "../engine/storage/history";
import { useGameSetup } from "../engine/storage/setup-preferences";
import { BoardMatchLayout } from "../engine/ui/BoardMatchLayout";
import { GameResultBar } from "../engine/ui/GameResultBar";
import { GameThinkingIndicator } from "../engine/ui/GameThinkingIndicator";
import {
  GameMenuActionButton,
  GameToolbarAction,
} from "../engine/ui/GameToolbar";
import { useLocalGameSession } from "../engine/use-game-session";
import { playCheckSound, playFinishSound, playMoveSound } from "./audio";
import { matchResultLabel, resultReasonLabel, sideName } from "./labels";
import { createInitialXiangqiState, legalMoves } from "./rules";
import { xiangqiSessions } from "./session";
import {
  XIANGQI_GAME_ID,
  type XiangqiHistoryPayload,
  type XiangqiMode,
  type XiangqiSession,
} from "./types";
import { XiangqiStage } from "./XiangqiStage";

export type { XiangqiOnlineViewProps };

const PREVIEW_STATE = createInitialXiangqiState();
const PREVIEW_MODE: XiangqiMode = { kind: "hotseat" };

export function XiangqiMatch({
  mode,
  setupOverlay = null,
  onRematch,
  onExit,
  onFinishedChange,
}: {
  mode: Exclude<XiangqiMode, { kind: "online" }> | null;
  setupOverlay?: ReactNode;
  onRematch: () => void;
  onExit: () => void;
  onFinishedChange: (finished: boolean) => void;
}) {
  const volume = useSettingsStore((state) => state.gamesVolume);
  const session = useLocalGameSession(xiangqiSessions, ({ resolution }) => {
    playMoveSound(volume, resolution.presentation.captured !== null);
    if (resolution.state.resultReason === "checkmate") {
      playCheckSound(volume, true);
    } else if (resolution.state.inCheck) {
      playCheckSound(volume);
    } else if (resolution.state.finished) {
      playFinishSound(volume);
    }
  });
  return (
    <XiangqiMatchView
      mode={mode}
      session={session}
      setupOverlay={setupOverlay}
      onRematch={onRematch}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
    />
  );
}

export function XiangqiMatchView({
  mode,
  session,
  setupOverlay = null,
  onRematch,
  onExit,
  online,
  onFinishedChange,
}: {
  mode: XiangqiMode | null;
  session: XiangqiSession | null;
  setupOverlay?: ReactNode;
  onRematch: () => void;
  onExit: () => void;
  online?: XiangqiOnlineViewProps;
  onFinishedChange: (finished: boolean) => void;
}) {
  const { t } = useLingui();
  const [setupPref] = useGameSetup(XIANGQI_GAME_ID);
  const runner = session?.runner ?? null;
  const local = session?.local ?? null;
  const snapshot = useOptionalMatchSnapshot(runner);
  const live = Boolean(mode && runner && snapshot);
  const activeMode = mode ?? PREVIEW_MODE;
  const state = snapshot?.state ?? PREVIEW_STATE;
  const [reversed, setReversed] = useState(false);
  const addRecord = useGamesHistoryStore((store) => store.addRecord);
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
  const currentLegalMoves = activeIsLocal ? legalMoves(state) : [];

  useEffect(() => {
    onFinishedChange(live && state.finished);
  }, [onFinishedChange, live, state.finished]);

  useEffect(() => {
    if (
      !live ||
      !state.finished ||
      !state.resultReason ||
      !runner ||
      !mode ||
      !snapshot
    )
      return;
    if (recordedIdRef.current === runner.id) return;
    recordedIdRef.current = runner.id;
    addRecord({
      id: runner.id,
      gameId: XIANGQI_GAME_ID,
      finishedAt: Date.now(),
      payload: {
        mode: mode.kind,
        difficulty: mode.kind === "ai" ? mode.difficulty : undefined,
        winnerSeat: snapshot.winnerSeat,
        reason: state.resultReason,
        moves: state.moveCount,
        localSeat:
          mode.kind === "online"
            ? online?.localSeat
            : mode.kind === "ai"
              ? mode.localSeat
              : undefined,
      } satisfies XiangqiHistoryPayload,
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
    state.resultReason,
  ]);

  const sideNameValue = sideName(activeMode, state.turnSeat, online);
  const winnerSeat = snapshot?.winnerSeat ?? null;
  const setupFlipped =
    (setupPref.mode ?? "ai") === "ai" && setupPref.localSeat === 1;
  const flipped = live
    ? (activeMode.kind === "online"
        ? online?.localSeat === 1
        : activeMode.kind === "ai" && activeMode.localSeat === 1) !== reversed
    : setupFlipped;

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
            <Trans>轮到 {sideNameValue}</Trans>
          )
        }
        mode={activeMode}
        localSeat={localSeat}
        activeSeat={snapshot?.activeSeat ?? null}
        red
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
        playerStats={
          state.inCheck
            ? {
                [state.turnSeat === localSeat ? "local" : "opponent"]: (
                  <span className="text-destructive">
                    <Trans>将军</Trans>
                  </span>
                ),
              }
            : undefined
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
        menuActions={
          <GameMenuActionButton
            icon={RotateCw}
            aria-pressed={reversed}
            onClick={() => setReversed((value) => !value)}
          >
            <Trans>翻转棋盘</Trans>
          </GameMenuActionButton>
        }
      >
        <XiangqiStage
          board={state.board}
          turnSeat={state.turnSeat}
          legalMoves={currentLegalMoves}
          lastMove={state.lastMove}
          inCheck={state.inCheck}
          interactive={activeIsLocal && !state.finished}
          flipped={flipped}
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
          celebrate={
            winnerSeat !== null &&
            (activeMode.kind === "hotseat" || winnerSeat === localSeat)
          }
          replayRecordId={runner.id}
          replayFrom="/games/xiangqi"
          details={
            <span>
              {resultReasonLabel(state.resultReason)} ·{" "}
              <Plural
                value={{
                  moveCount: state.moveCount,
                }}
                one="共 # 手"
                other="共 # 手"
              />
            </span>
          }
          rematchWaiting={online?.rematchWaiting}
          onRematch={onRematch}
          onExit={onExit}
        />
      ) : null}
    </>
  );
}
