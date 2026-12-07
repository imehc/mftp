import { createBoardSession } from "../engine/board-session";
import { GameSessionStore } from "../engine/game-session-store";
import { exitOnlineRoom } from "../engine/online/online-session-store";
import { gomokuAiStrategy } from "./ai";
import { gomokuCheckpointSchema } from "./checkpoint";
import { createInitialGomokuState, gomokuGame } from "./rules";
import type { GomokuMode, GomokuMove, GomokuState } from "./types";
import { GOMOKU_GAME_ID } from "./types";

export { gomokuCheckpointSchema, gomokuStateSchema } from "./checkpoint";

export const gomokuSessions = new GameSessionStore<
  GomokuMode,
  GomokuState,
  GomokuMove,
  GomokuMove
>({
  gameId: GOMOKU_GAME_ID,
  checkpointVersion: 2,
  schema: gomokuCheckpointSchema,
  create: (mode, hooks, checkpoint) =>
    createBoardSession(
      mode,
      gomokuGame,
      createInitialGomokuState(),
      gomokuAiStrategy,
      hooks,
      checkpoint,
    ),
  online: (mode) => mode.kind === "online",
  exitOnline: () => exitOnlineRoom(GOMOKU_GAME_ID),
});
