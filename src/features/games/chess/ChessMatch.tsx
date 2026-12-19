import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Chess, type Square } from "chess.js";
import { Handshake, RotateCw, Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { Switch } from "~/components/ui/switch";
import { PropertyRow } from "~/components/workbench";
import { useSettingsStore } from "~/store/settings";

import { useOptionalMatchSnapshot } from "../engine/match";
import type { OnlineViewProps } from "../engine/online/matchTypes";
import { useBoardAccentColor } from "../engine/render/use-board-accent";
import { useGamesHistoryStore } from "../engine/storage/history";
import { useGameSetup } from "../engine/storage/setup-preferences";
import { BoardMatchLayout } from "../engine/ui/BoardMatchLayout";
import { GameSelect } from "../engine/ui/BoardModeMenu";
import { GameResultBar } from "../engine/ui/GameResultBar";
import { GameThinkingIndicator } from "../engine/ui/GameThinkingIndicator";
import {
  GameMenuActionButton,
  GameToolbarAction,
} from "../engine/ui/GameToolbar";
import { useLocalGameSession } from "../engine/use-game-session";
import { playChessMove } from "./audio";
import { DrawClaimDialog, PromotionDialog } from "./ChessDialogs";
import { ChessStage } from "./ChessStage";
import { chessResultLabel, pieceNames, resultNames, sideName } from "./labels";
import {
  applyChessMove,
  claimReason,
  createChessState,
  legalTurns,
  seatFor,
} from "./rules";
import { chessSessions } from "./session";
import {
  CHESS_GAME_ID,
  type ChessHistoryPayload,
  type ChessMode,
  type ChessMove,
  type ChessSession,
  type ChessTurn,
  type ChessView,
  type Promotion,
} from "./types";
import { chessUndoPlies } from "./undo";

const PREVIEW_STATE = createChessState();
const PREVIEW_MODE: ChessMode = { kind: "hotseat" };

interface MatchProps {
  mode: ChessMode | null;
  setupOverlay?: ReactNode;
  onRematch(): void;
  onExit(): void;
  onFinishedChange(finished: boolean): void;
}

/** 使用独立 useId 避免桌面信息弹层与移动端菜单同时挂载时重复表单控件 ID。 */
function ChessParameters({
  showNames,
  onShowNames,
  view,
  onView,
}: {
  showNames: boolean;
  onShowNames(value: boolean): void;
  view: ChessView;
  onView(value: ChessView): void;
}) {
  const { t } = useLingui();
  const namesId = useId();
  return (
    <div className="flex flex-col gap-2">
      <PropertyRow
        label={
          <label htmlFor={namesId} className="cursor-pointer text-xs">
            <Trans>显示棋子名称</Trans>
          </label>
        }
        className="min-h-8 py-0.5"
      >
        <Switch
          id={namesId}
          checked={showNames}
          onCheckedChange={onShowNames}
        />
      </PropertyRow>
      <GameSelect
        label={<Trans>棋盘视角</Trans>}
        value={view}
        onChange={(value) => onView(value as ChessView)}
        options={[
          { value: "table", label: t`立体视角` },
          { value: "top", label: t`正上方俯视` },
        ]}
      />
    </div>
  );
}

export function ChessMatch(props: MatchProps) {
  const volume = useSettingsStore((state) => state.gamesVolume);
  const session = useLocalGameSession(chessSessions, ({ resolution }) =>
    playChessMove(volume, !!resolution.state.result),
  );
  return <ChessMatchView {...props} session={session} />;
}

export function ChessMatchView({
  mode,
  session,
  setupOverlay = null,
  onRematch,
  onExit,
  onFinishedChange,
  online,
}: MatchProps & { session: ChessSession | null; online?: OnlineViewProps }) {
  const { t } = useLingui();
  const [setupPref] = useGameSetup(CHESS_GAME_ID);
  const runner = session?.runner ?? null;
  const local = session?.local ?? null;
  const snapshot = useOptionalMatchSnapshot(runner);
  const live = Boolean(mode && runner && snapshot);
  const activeMode = mode ?? PREVIEW_MODE;
  const state = snapshot?.state ?? PREVIEW_STATE;
  const chess = new Chess(state.fen);
  const seat = seatFor(chess.turn());
  const finished = state.result !== null;
  const localSeat =
    activeMode.kind === "ai" ? activeMode.localSeat : (online?.localSeat ?? 0);
  const [selection, setSelection] = useState<{
    fen: string;
    square: Square;
  } | null>(null);
  const selected = selection?.fen === state.fen ? selection.square : null;
  const [pending, setPending] = useState<{
    fen: string;
    from: Square;
    to: Square;
  } | null>(null);
  const [draw, setDraw] = useState<{ fen: string; move: ChessTurn } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [view, setView] = useState<ChessView>("top");
  const [reversed, setReversed] = useState(false);
  const accent = useBoardAccentColor();
  const [showNames, setShowNames] = useState(true);
  const names = {
    k: t(pieceNames.k),
    q: t(pieceNames.q),
    r: t(pieceNames.r),
    b: t(pieceNames.b),
    n: t(pieceNames.n),
    p: t(pieceNames.p),
  };
  const kind =
    live && snapshot!.activeSeat !== null
      ? runner!.controllers[snapshot!.activeSeat]?.kind
      : null;
  const active =
    live &&
    snapshot!.phase === "awaiting-move" &&
    kind === "local" &&
    !online?.undoWaiting;
  const interactive =
    active &&
    !busy &&
    pending?.fen !== state.fen &&
    draw?.fen !== state.fen &&
    !optionsOpen;
  const undoPlies =
    live && runner && snapshot
      ? chessUndoPlies(
          runner,
          snapshot,
          activeMode.kind === "hotseat" ? undefined : localSeat,
        )
      : 0;
  const addRecord = useGamesHistoryStore((store) => store.addRecord);
  const recordedIdRef = useRef<string | null>(null);

  useEffect(
    () => onFinishedChange(live && finished),
    [onFinishedChange, live, finished],
  );

  useEffect(() => {
    if (!live || !state.result || !runner || !mode) return;
    if (recordedIdRef.current === runner.id) return;
    recordedIdRef.current = runner.id;
    addRecord({
      id: runner.id,
      gameId: CHESS_GAME_ID,
      finishedAt: Date.now(),
      payload: {
        mode: mode.kind,
        difficulty: mode.kind === "ai" ? mode.difficulty : undefined,
        winnerSeat: state.winnerSeat,
        result: state.result,
        moves: state.ply,
        localSeat: mode.kind === "hotseat" ? undefined : localSeat,
      } satisfies ChessHistoryPayload,
    });
  }, [
    addRecord,
    live,
    runner,
    mode,
    state.result,
    state.winnerSeat,
    state.ply,
    localSeat,
  ]);

  const legal = active ? legalTurns(state, selected ?? undefined) : [];
  const targets = selected
    ? Array.from(new Set(legal.map((move) => move.to)))
    : [];
  const result = chessResultLabel(activeMode, state.winnerSeat, localSeat);
  const player =
    activeMode.kind === "hotseat" ? (
      sideName(seat)
    ) : seat === localSeat ? (
      <Trans>你</Trans>
    ) : activeMode.kind === "ai" ? (
      <Trans>电脑</Trans>
    ) : (
      online?.peerName || <Trans>对方</Trans>
    );

  function submit(move: ChessMove) {
    if (
      !live ||
      !runner ||
      !local ||
      runner.getSnapshot() !== snapshot ||
      !active ||
      !local.awaitingInput
    )
      return;
    local.submit(move);
    setSelection(null);
    setPending(null);
    setDraw(null);
  }

  function complete(turn: ChessTurn) {
    // 预声明和棋在提交前选择；不先落子再回滚，联机只传递一个原子动作。
    const next = applyChessMove(state, { type: "move", ...turn }, seat).state;
    if (!next.result && claimReason(state, turn)) {
      setPending(null);
      setDraw({ fen: state.fen, move: turn });
    } else submit({ type: "move", ...turn });
  }

  function attempt(from: Square, to: Square) {
    if (!interactive) return;
    const candidates = legalTurns(state, from).filter((move) => move.to === to);
    if (!candidates.length) return;
    if (candidates.some((move) => move.promotion))
      setPending({ fen: state.fen, from, to });
    else complete(candidates[0]);
  }

  function select(square: Square) {
    if (!interactive) return;
    if (selected && targets.includes(square)) {
      attempt(selected, square);
      return;
    }
    const piece = chess.get(square);
    setSelection(
      piece?.color === chess.turn() && selected !== square
        ? { fen: state.fen, square }
        : null,
    );
  }

  const checkBadge =
    !finished && chess.isCheck() ? (
      <span className="text-destructive">
        <Trans>将军</Trans>
      </span>
    ) : undefined;
  const checkSeatIsLocal = seat === localSeat;
  const celebrate =
    state.winnerSeat !== null &&
    (activeMode.kind === "hotseat" || state.winnerSeat === localSeat);
  const tone = state.winnerSeat === null ? "draw" : celebrate ? "win" : "loss";
  const setupFlipped =
    (setupPref.mode ?? "ai") === "ai" && setupPref.localSeat === 1;
  const flipped = live
    ? (activeMode.kind !== "hotseat" && localSeat === 1) !== reversed
    : setupFlipped;

  return (
    <>
      <BoardMatchLayout
        setupActive={!live}
        setupOverlay={!live ? setupOverlay : null}
        title={
          finished ? (
            result
          ) : chess.isCheck() ? (
            <Trans>将军 · 轮到 {player}</Trans>
          ) : (
            <Trans>轮到 {player}</Trans>
          )
        }
        mode={activeMode}
        localSeat={localSeat === 0 ? 0 : 1}
        activeSeat={finished ? null : seat}
        firstColor="white"
        finished={finished}
        stageClassName="flex flex-col px-0 pt-0"
        playerStats={
          checkBadge
            ? checkSeatIsLocal
              ? { local: checkBadge }
              : { opponent: checkBadge }
            : undefined
        }
        activity={
          !finished ? (
            online?.undoWaiting ? (
              <Trans>等待对方同意悔棋…</Trans>
            ) : kind === "computer" ? (
              <GameThinkingIndicator />
            ) : online && kind === "remote" ? (
              <Trans>等待对方落子…</Trans>
            ) : null
          ) : null
        }
        metrics={
          <span>
            <Plural
              value={{ moveNumber: state.ply + (finished ? 0 : 1) }}
              one="第 # 手"
              other="第 # 手"
            />
          </span>
        }
        details={
          state.result ? <span>{t(resultNames[state.result])}</span> : undefined
        }
        parameters={
          <ChessParameters
            showNames={showNames}
            onShowNames={setShowNames}
            view={view}
            onView={setView}
          />
        }
        controls={
          <>
            <GameToolbarAction
              icon={Undo2}
              label={t`悔棋`}
              disabled={busy || undoPlies === 0 || !!online?.undoWaiting}
              onClick={() => {
                setSelection(null);
                setPending(null);
                setDraw(null);
                if (online) online.onRequestUndo(undoPlies);
                else runner?.undo(undoPlies);
              }}
            />
            {claimReason(state) && (
              <GameToolbarAction
                secondary
                icon={Handshake}
                label={t`申领和棋`}
                disabled={!active || busy}
                onClick={() => submit({ type: "claim" })}
              />
            )}
          </>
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
        onInfoOpenChange={setOptionsOpen}
      >
        <ChessStage
          state={state}
          selected={selected}
          targets={targets}
          focus={null}
          view={view}
          flipped={flipped}
          accent={accent}
          labels={live && showNames ? names : null}
          interactive={interactive}
          onSquare={select}
          onDrop={attempt}
          onBusy={setBusy}
          notice={online?.notice}
        />
      </BoardMatchLayout>
      <PromotionDialog
        open={pending?.fen === state.fen && active}
        onClose={() => setPending(null)}
        onChoose={(promotion: Promotion) => {
          if (pending?.fen === state.fen)
            complete({ from: pending.from, to: pending.to, promotion });
        }}
      />
      <DrawClaimDialog
        move={draw?.fen === state.fen && active ? draw.move : null}
        onClose={() => setDraw(null)}
        onPlay={() => {
          if (draw?.fen === state.fen) submit({ type: "move", ...draw.move });
        }}
        onClaim={() => {
          if (draw?.fen === state.fen)
            submit({ type: "claim", intended: draw.move });
        }}
      />
      {live && finished && runner && (
        <GameResultBar
          title={result}
          tone={tone}
          details={
            <>
              {state.result ? <>{t(resultNames[state.result])} · </> : null}
              <Plural
                value={{ moveCount: state.ply }}
                one="共 # 手"
                other="共 # 手"
              />
            </>
          }
          celebrate={celebrate}
          replayRecordId={runner.id}
          replayFrom="/games/chess"
          rematchWaiting={online?.rematchWaiting}
          onRematch={onRematch}
          onExit={onExit}
        />
      )}
    </>
  );
}
