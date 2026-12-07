import { createBoardSession } from "../engine/board-session";
import { GameSessionStore } from "../engine/game-session-store";
import { exitOnlineRoom } from "../engine/online/online-session-store";
import { xiangqiAiStrategy } from "./ai";
import { xiangqiCheckpointSchema } from "./checkpoint";
import { createInitialXiangqiState, xiangqiGame } from "./rules";
import type {
  XiangqiMode,
  XiangqiMove,
  XiangqiPresentation,
  XiangqiState,
} from "./types";
import { XIANGQI_GAME_ID } from "./types";

export { xiangqiCheckpointSchema, xiangqiStateSchema } from "./checkpoint";

export const xiangqiSessions = new GameSessionStore<
  XiangqiMode,
  XiangqiState,
  XiangqiMove,
  XiangqiPresentation
>({
  gameId: XIANGQI_GAME_ID,
  schema: xiangqiCheckpointSchema,
  create: (mode, hooks, checkpoint) =>
    createBoardSession(
      mode,
      xiangqiGame,
      createInitialXiangqiState(),
      xiangqiAiStrategy,
      hooks,
      checkpoint,
    ),
  online: (mode) => mode.kind === "online",
  exitOnline: () => exitOnlineRoom(XIANGQI_GAME_ID),
});
