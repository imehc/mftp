import { Trans, useLingui } from "@lingui/react/macro";

import type { GameHistoryRecord } from "../../engine/storage/history";
import { GameAnimatedNumber } from "../../engine/ui/GameAnimatedNumber";
import { GameMatchDisplay } from "../../engine/ui/GameMatchDisplay";
import {
  type GamePlayerColor,
  type GamePlayerIdentity,
  GamePlayerLabel,
} from "../../engine/ui/GamePlayerLabel";
import type { GoState } from "../../go/types";
import type { JunqiObservation } from "../../junqi/view-types";
import type { ReversiState } from "../../reversi/types";
import type { ReplayDocument } from "../types";

export function ReplayMatchStatus({
  record,
  replay,
  index,
  animate,
}: {
  record: GameHistoryRecord;
  replay: ReplayDocument;
  index: number;
  animate: boolean;
}) {
  const { t } = useLingui();
  const frame = replay.frames[index];
  const position = frame.positions[replay.views.indexOf(replay.defaultView)];
  const payload = record.payload as { mode?: string; localSeat?: number };
  const localSeat = payload.localSeat ?? replay.defaultView;
  const hotseat = payload.mode === "hotseat";
  const opponentIdentity = hotseat
    ? "player2"
    : payload.mode === "ai"
      ? "computer"
      : "opponent";
  let colors: [GamePlayerColor | null, GamePlayerColor | null] = [
    "black",
    "white",
  ];
  if (replay.gameId === "chess") colors = ["white", "black"];
  if (replay.gameId === "xiangqi" || replay.gameId === "junqi")
    colors = ["red", "black"];
  if (replay.gameId === "junqi") {
    const { viewerSide } = (position as JunqiObservation).view;
    colors =
      viewerSide === null
        ? [null, null]
        : viewerSide === localSeat
          ? ["red", "black"]
          : ["black", "red"];
  }

  const label = (seat: number, identity: GamePlayerIdentity) => {
    const count =
      replay.gameId === "go"
        ? (position as GoState).captures[seat]
        : replay.gameId === "reversi"
          ? (position as ReversiState).board.filter((stone) => stone === seat)
              .length
          : null;
    return (
      <span className="inline-flex items-center gap-1.5">
        <GamePlayerLabel identity={identity} color={colors[seat]} />
        {count !== null ? (
          <span
            className="text-muted-foreground"
            title={
              replay.gameId === "go"
                ? t({
                    message: "提子",
                    comment: "围棋该玩家已提掉的对方棋子数",
                  })
                : t({
                    message: "棋子数量",
                    comment: "黑白棋该玩家当前在棋盘上的棋子数",
                  })
            }
          >
            <GameAnimatedNumber
              value={count}
              sequence={index}
              instant={!animate}
            />
          </span>
        ) : null}
      </span>
    );
  };

  return (
    <div className="shrink-0 px-3 py-2 md:px-4">
      <GameMatchDisplay
        players={{
          local: label(localSeat, hotseat ? "player1" : "you"),
          opponent: label(localSeat === 0 ? 1 : 0, opponentIdentity),
          active: frame.finished
            ? undefined
            : frame.activeSeat === localSeat
              ? "local"
              : "opponent",
        }}
        metrics={
          frame.finished ? (
            <Trans>已结束</Trans>
          ) : (
            t({
              message: `第 ${index} 步`,
              comment: "回放当前已确认步骤，从初始局面第零步起",
            })
          )
        }
      />
    </div>
  );
}
