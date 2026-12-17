import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { useSettingsStore } from "~/store/settings";

import { useOptionalMatchSnapshot } from "../engine/match";
import type { OnlineViewProps } from "../engine/online/matchTypes";
import { useGamesHistoryStore } from "../engine/storage/history";
import { BoardMatchLayout } from "../engine/ui/BoardMatchLayout";
import { GameAnimatedNumber } from "../engine/ui/GameAnimatedNumber";
import { GameResultBar } from "../engine/ui/GameResultBar";
import { GameThinkingIndicator } from "../engine/ui/GameThinkingIndicator";
import { GameToolbarAction } from "../engine/ui/GameToolbar";
import { useLocalGameSession } from "../engine/use-game-session";
import { playFinishSound, playStoneSound } from "./audio";
import { matchResultLabel, seatName } from "./labels";
import { ReversiStage } from "./ReversiStage";
import { countStones, createInitialReversiState } from "./rules";
import { reversiSessions } from "./session";
import {
  REVERSI_GAME_ID,
  type ReversiHistoryPayload,
  type ReversiMode,
  type ReversiSession,
} from "./types";
import { matchUndoPlies } from "./undo";
import { useReversiPassNotice } from "./use-reversi-pass-notice";

const PREVIEW_STATE = createInitialReversiState();
const PREVIEW_MODE: ReversiMode = { kind: "hotseat" };

interface MatchProps {
  mode: ReversiMode | null;
  setupOverlay?: ReactNode;
  onRematch(): void;
  onExit(): void;
  onFinishedChange(finished: boolean): void;
}

export function ReversiMatch(props: MatchProps) {
  const volume = useSettingsStore((state) => state.gamesVolume);
  const session = useLocalGameSession(reversiSessions, ({ resolution }) => {
    playStoneSound(volume);
    if (resolution.state.finished) playFinishSound(volume);
  });
  return <ReversiMatchView {...props} session={session} />;
}

export function ReversiMatchView({
  mode,
  session,
  setupOverlay = null,
  onRematch,
  onExit,
  online,
  onFinishedChange,
}: MatchProps & { session: ReversiSession | null; online?: OnlineViewProps }) {
  const { t } = useLingui();
  const runner = session?.runner ?? null;
  const local = session?.local ?? null;
  const snapshot = useOptionalMatchSnapshot(runner);
  const live = Boolean(mode && runner && snapshot);
  const activeMode = mode ?? PREVIEW_MODE;
  const state = snapshot?.state ?? PREVIEW_STATE;
  const passNotice = useReversiPassNotice(runner?.id ?? "preview", state);
  const addRecord = useGamesHistoryStore((store) => store.addRecord);
  const recordedIdRef = useRef<string | null>(null);

  const activeKind =
    live && snapshot!.activeSeat !== null
      ? runner!.controllers[snapshot!.activeSeat]?.kind
      : null;
  const activeIsLocal =
    live &&
    snapshot!.phase === "awaiting-move" &&
    activeKind === "local" &&
    !online?.undoWaiting;
  const computerThinking =
    live && snapshot!.phase === "awaiting-move" && activeKind === "computer";
  const localSeat =
    activeMode.kind === "online"
      ? (online?.localSeat ?? 0)
      : activeMode.kind === "ai"
        ? activeMode.localSeat
        : 0;
  const undoPlies =
    live && runner && snapshot
      ? matchUndoPlies(
          runner,
          snapshot,
          activeMode.kind === "hotseat" ? undefined : localSeat,
        )
      : 0;
  const canUndo =
    live &&
    snapshot!.phase === "awaiting-move" &&
    undoPlies > 0 &&
    !online?.undoWaiting;
  const { black, white } = countStones(state.board);

  useEffect(() => {
    onFinishedChange(live && state.finished);
  }, [onFinishedChange, live, state.finished]);

  useEffect(() => {
    if (!live || !state.finished || !runner || !mode) return;
    if (recordedIdRef.current === runner.id) return;
    recordedIdRef.current = runner.id;
    addRecord({
      id: runner.id,
      gameId: REVERSI_GAME_ID,
      finishedAt: Date.now(),
      payload: {
        mode: mode.kind,
        difficulty: mode.kind === "ai" ? mode.difficulty : undefined,
        winnerSeat: state.winnerSeat,
        moves: state.moveCount,
        localSeat: mode.kind === "hotseat" ? undefined : localSeat,
        black,
        white,
      } satisfies ReversiHistoryPayload,
    });
  }, [
    addRecord,
    live,
    runner,
    mode,
    state.finished,
    state.moveCount,
    state.winnerSeat,
    localSeat,
    black,
    white,
  ]);

  const currentPlayer = seatName(activeMode, state.turnSeat, online);
  const celebrate =
    state.winnerSeat !== null &&
    (activeMode.kind === "hotseat" || state.winnerSeat === localSeat);
  const tone = state.winnerSeat === null ? "draw" : celebrate ? "win" : "loss";

  return (
    <>
      <BoardMatchLayout
        setupActive={!live}
        setupOverlay={!live ? setupOverlay : null}
        title={
          state.finished ? (
            matchResultLabel(activeMode, state.winnerSeat, online)
          ) : (
            <Trans>轮到 {currentPlayer}</Trans>
          )
        }
        mode={activeMode}
        localSeat={localSeat}
        activeSeat={snapshot?.activeSeat ?? null}
        finished={state.finished}
        stageClassName="flex flex-col px-0 pt-0"
        playerStats={{
          local: (
            <Trans comment="黑白棋当前拥有的棋子数量">
              棋子{" "}
              <GameAnimatedNumber
                value={localSeat === 0 ? black : white}
                sequence={state.moveCount}
              />
            </Trans>
          ),
          opponent: (
            <Trans comment="黑白棋当前拥有的棋子数量">
              棋子{" "}
              <GameAnimatedNumber
                value={localSeat === 0 ? white : black}
                sequence={state.moveCount}
              />
            </Trans>
          ),
        }}
        activity={
          !state.finished ? (
            online?.undoWaiting ? (
              <Trans>等待对方同意悔棋…</Trans>
            ) : computerThinking ? (
              <GameThinkingIndicator />
            ) : online && activeKind === "remote" ? (
              <Trans>等待对方落子…</Trans>
            ) : null
          ) : null
        }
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
        <ReversiStage
          state={state}
          notice={live ? passNotice : null}
          onlineNotice={online?.notice ?? null}
          interactive={activeIsLocal}
          onPlay={(move) => {
            if (live) local?.submit(move);
          }}
        />
      </BoardMatchLayout>
      {live && state.finished && runner && (
        <GameResultBar
          title={matchResultLabel(activeMode, state.winnerSeat, online)}
          tone={tone}
          details={
            <>
              <Trans comment="黑白棋终局计分，黑白分别为棋子数量">
                黑 {black} : 白 {white}
              </Trans>{" "}
              ·{" "}
              <Plural
                value={{ moveCount: state.moveCount }}
                one="共 # 手"
                other="共 # 手"
              />
            </>
          }
          celebrate={celebrate}
          replayRecordId={runner.id}
          replayFrom="/games/reversi"
          rematchWaiting={online?.rematchWaiting}
          onRematch={onRematch}
          onExit={onExit}
        />
      )}
    </>
  );
}
