import { type ReactNode, useEffect } from "react";

import type { MoveResolution, SeatIndex } from "../types";
import type { OnlineGame, OnlineRound, OnlineViewProps } from "./matchTypes";
import { OnlineLobby } from "./OnlineLobby";
import { OnlineMatchDialogs } from "./OnlineMatchDialogs";
import type { MoveParser } from "./protocol";
import type { OnlineMatchSession } from "./session";
import { useOnlineMatch } from "./useOnlineMatch";
import { useOnlineRoom } from "./useOnlineRoom";

/** 公开信息棋类共用的局域网联机流程：大厅交接 + 控制器绑定 + 协商弹窗。 */
export function BoardOnlineFlow<S, M, P>({
  gameId,
  onlineGame,
  parseMove,
  present,
  undoInformation,
  onRoundCleanup,
  renderMatch,
  onPlayingChange,
  onLobbyExit,
  onExit,
  onFinishedChange,
}: {
  gameId: string;
  onlineGame: OnlineGame<S, M, P>;
  parseMove: MoveParser<M>;
  present(resolution: MoveResolution<S, P>): void;
  undoInformation?: ReactNode;
  onRoundCleanup?(): void;
  renderMatch(props: {
    round: number;
    session: OnlineRound<S, M, P>;
    online: OnlineViewProps;
    onRematch(): void;
    onExit(): void;
    onFinishedChange(finished: boolean): void;
  }): ReactNode;
  onPlayingChange(playing: boolean): void;
  onLobbyExit?(): void;
  onExit(): void;
  onFinishedChange(finished: boolean): void;
}) {
  const { owner, ready } = useOnlineRoom(gameId, onlineGame);
  useEffect(() => {
    onPlayingChange(ready !== null);
  }, [ready, onPlayingChange]);
  if (!ready) {
    return (
      <OnlineLobby<M>
        gameId={gameId}
        parseMove={parseMove}
        owner={owner}
        onExit={onLobbyExit ?? onExit}
      />
    );
  }
  return (
    <BoardOnlineMatch
      session={ready.session}
      present={present}
      undoInformation={undoInformation}
      onRoundCleanup={onRoundCleanup}
      renderMatch={renderMatch}
      onExit={onExit}
      onFinishedChange={onFinishedChange}
    />
  );
}

function BoardOnlineMatch<S, M, P>({
  session,
  present,
  undoInformation,
  onRoundCleanup,
  renderMatch,
  onExit,
  onFinishedChange,
}: {
  session: OnlineMatchSession<M>;
  present(resolution: MoveResolution<S, P>): void;
  undoInformation?: ReactNode;
  onRoundCleanup?(): void;
  renderMatch(props: {
    round: number;
    session: OnlineRound<S, M, P>;
    online: OnlineViewProps;
    onRematch(): void;
    onExit(): void;
    onFinishedChange(finished: boolean): void;
  }): ReactNode;
  onExit(): void;
  onFinishedChange(finished: boolean): void;
}) {
  const {
    controller,
    notice,
    snapshot,
    undoFlow,
    endReason,
    rematchWaiting,
    rematchIncoming,
  } = useOnlineMatch<S, M, P>(session, present);

  useEffect(() => () => onRoundCleanup?.(), [snapshot.round, onRoundCleanup]);

  return (
    <>
      {renderMatch({
        round: snapshot.round,
        session: snapshot.match,
        online: {
          notice,
          peerName: session.peerName,
          localSeat: (snapshot.localSeat === 1 ? 1 : 0) as SeatIndex,
          undoWaiting: undoFlow?.kind === "waiting",
          rematchWaiting,
          onRequestUndo: controller.requestUndo,
        },
        onRematch: controller.requestRematch,
        onExit,
        onFinishedChange,
      })}
      <OnlineMatchDialogs
        undoFlow={undoFlow}
        undoInformation={undoInformation}
        onRespondUndo={controller.respondUndo}
        rematchIncoming={rematchIncoming}
        onRespondRematch={controller.respondRematch}
        endReason={endReason}
        onExit={onExit}
      />
    </>
  );
}
