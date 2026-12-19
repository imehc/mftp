/**
 * 本地对局装配（人机 / 同屏）以及本地与联机共用的对局视图：状态栏、
 * 持久化棋盘舞台与结果条。桌面端开局配置浮窗直接叠在同一棋盘实例上，零闪烁衔接。
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { SkipForward, Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import type { LightNoticeMessage } from "~/components/LightNotice";
import { useSettingsStore } from "~/store/settings";

import { useOptionalMatchSnapshot } from "../engine/match";
import type { OnlineViewProps } from "../engine/online/matchTypes";
import { useGamesHistoryStore } from "../engine/storage/history";
import { useGameSetup } from "../engine/storage/setup-preferences";
import { BoardMatchLayout } from "../engine/ui/BoardMatchLayout";
import { GameAnimatedNumber } from "../engine/ui/GameAnimatedNumber";
import { GameResultBar } from "../engine/ui/GameResultBar";
import { GameThinkingIndicator } from "../engine/ui/GameThinkingIndicator";
import { GameToolbarAction } from "../engine/ui/GameToolbar";
import { useLocalGameSession } from "../engine/use-game-session";
import { playCaptureSound, playFinishSound, playStoneSound } from "./audio";
import { GoStage } from "./GoStage";
import { matchResultLabel, scoreLine, seatName } from "./labels";
import { cellIndex, createInitialGoState, legalPlays } from "./rules";
import { goSessions } from "./session";
import {
  type BoardSize,
  DEFAULT_BOARD_SIZE,
  GO_GAME_ID,
  type GoHistoryPayload,
  type GoMode,
  type GoSession,
  type GoState,
} from "./types";

export type { OnlineViewProps };

const PREVIEW_STATES = new Map<BoardSize, GoState>();

function previewStateFor(boardSize: BoardSize): GoState {
  let cached = PREVIEW_STATES.get(boardSize);
  if (!cached) {
    cached = createInitialGoState(boardSize);
    PREVIEW_STATES.set(boardSize, cached);
  }
  return cached;
}

export function GoMatch({
  mode,
  setupOverlay = null,
  onRematch,
  onExit,
  onFinishedChange,
}: {
  mode: Exclude<GoMode, { kind: "online" }> | null;
  setupOverlay?: ReactNode;
  onRematch: () => void;
  onExit: () => void;
  onFinishedChange: (finished: boolean) => void;
}) {
  const volume = useSettingsStore((state) => state.gamesVolume);
  const session = useLocalGameSession(goSessions, ({ resolution }) => {
    if (resolution.presentation.captured.length > 0) playCaptureSound(volume);
    else playStoneSound(volume);
    if (resolution.state.finished) playFinishSound(volume);
  });
  return (
    <GoMatchView
      mode={mode}
      session={session}
      setupOverlay={setupOverlay}
      onRematch={onRematch}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
    />
  );
}

export function GoMatchView({
  mode,
  session,
  setupOverlay = null,
  onRematch,
  onExit,
  online,
  onFinishedChange,
}: {
  mode: GoMode | null;
  session: GoSession | null;
  setupOverlay?: ReactNode;
  onRematch: () => void;
  onExit: () => void;
  online?: OnlineViewProps;
  onFinishedChange: (finished: boolean) => void;
}) {
  const { t } = useLingui();
  const [setupPref] = useGameSetup(GO_GAME_ID);
  const previewBoardSize = setupPref.boardSize ?? DEFAULT_BOARD_SIZE;
  const runner = session?.runner ?? null;
  const local = session?.local ?? null;
  const snapshot = useOptionalMatchSnapshot(runner);
  const live = Boolean(mode && runner && snapshot);
  const activeMode: GoMode = mode ?? {
    kind: "hotseat",
    boardSize: previewBoardSize,
  };
  const state = snapshot?.state ?? previewStateFor(previewBoardSize);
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
  const legalPoints = (() => {
    const points = Array<boolean>(state.board.length).fill(false);
    if (!activeIsLocal) return points;
    for (const move of legalPlays(state)) {
      if (move.kind === "play") {
        points[cellIndex(state.boardSize, move.row, move.col)] = true;
      }
    }
    return points;
  })();

  useEffect(() => {
    onFinishedChange(live && state.finished);
  }, [onFinishedChange, live, state.finished]);

  useEffect(() => {
    if (!live || !state.finished || !runner || !mode || !snapshot) return;
    if (recordedIdRef.current === runner.id) return;
    recordedIdRef.current = runner.id;
    addRecord({
      id: runner.id,
      gameId: GO_GAME_ID,
      finishedAt: Date.now(),
      payload: {
        mode: mode.kind,
        difficulty: mode.kind === "ai" ? mode.difficulty : undefined,
        boardSize: state.boardSize,
        winnerSeat: snapshot.winnerSeat,
        moves: state.moveCount,
        score: state.finalScore ?? undefined,
        localSeat:
          mode.kind === "online"
            ? online?.localSeat
            : mode.kind === "ai"
              ? mode.localSeat
              : undefined,
      } satisfies GoHistoryPayload,
    });
  }, [
    addRecord,
    live,
    runner,
    mode,
    online,
    snapshot,
    state.finished,
    state.boardSize,
    state.finalScore,
    state.moveCount,
  ]);

  const submitPass = () => {
    if (live) local?.submit({ kind: "pass" });
  };

  const seatNameValue = seatName(activeMode, state.turnSeat, online);
  const localCaptures = state.captures[localSeat];
  const opponentCaptures = state.captures[localSeat === 0 ? 1 : 0];
  const winnerSeat = snapshot?.winnerSeat ?? null;
  const passNotice: LightNoticeMessage | null =
    live && state.consecutivePasses === 1 && !state.finished
      ? {
          id: `go-pass-${state.moveCount}`,
          message: t`上一手已停手：再停一手即终局，落子则重新计数`,
        }
      : null;

  return (
    <>
      <BoardMatchLayout
        setupActive={!live}
        setupOverlay={!live ? setupOverlay : null}
        notice={online?.notice ?? passNotice}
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
        playerStats={{
          local: (
            <span>
              <Trans comment="围棋已提掉的对方棋子数">
                提子{" "}
                <GameAnimatedNumber
                  value={localCaptures}
                  sequence={state.moveCount}
                />
              </Trans>
            </span>
          ),
          opponent: (
            <span>
              <Trans comment="围棋已提掉的对方棋子数">
                提子{" "}
                <GameAnimatedNumber
                  value={opponentCaptures}
                  sequence={state.moveCount}
                />
              </Trans>
            </span>
          ),
        }}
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
        details={
          state.consecutivePasses === 1 && !state.finished ? (
            <Trans>上一手已停手：再停一手即终局，落子则重新计数</Trans>
          ) : null
        }
        controls={
          <>
            <GameToolbarAction
              icon={Undo2}
              label={t`悔棋`}
              disabled={!canUndo}
              onClick={() =>
                online
                  ? online.onRequestUndo(undoPlies)
                  : runner?.undo(undoPlies)
              }
            />
            <GameToolbarAction
              icon={SkipForward}
              secondary
              label={t`停一手`}
              disabled={!activeIsLocal || state.finished}
              onClick={submitPass}
            />
          </>
        }
      >
        <GoStage
          key={state.boardSize}
          boardSize={state.boardSize}
          board={state.board}
          lastMove={state.lastMove}
          moveCount={state.moveCount}
          ghostSeat={state.turnSeat}
          interactive={activeIsLocal && !state.finished}
          legalPoints={legalPoints}
          onPlay={(move) => {
            if (!live || move.kind !== "play") return;
            const index = cellIndex(state.boardSize, move.row, move.col);
            if (legalPoints[index]) local?.submit(move);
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
          replayFrom="/games/go"
          details={
            <span className="flex flex-wrap justify-center gap-x-2 md:justify-start">
              {state.finalScore ? <span>{scoreLine(state)}</span> : null}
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
