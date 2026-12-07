import { createBoardSession } from "../engine/board-session";
import { GameSessionStore } from "../engine/game-session-store";
import { exitOnlineRoom } from "../engine/online/online-session-store";
import { goAiStrategy } from "./ai";
import { goCheckpointSchema } from "./checkpoint";
import { createInitialGoState, goGame } from "./rules";
import type { GoMode, GoMove, GoPresentation, GoState } from "./types";
import { GO_GAME_ID } from "./types";

export { goCheckpointSchema, goStateSchema } from "./checkpoint";

export const goSessions = new GameSessionStore<
  GoMode,
  GoState,
  GoMove,
  GoPresentation
>({
  gameId: GO_GAME_ID,
  schema: goCheckpointSchema,
  create: (mode, hooks, checkpoint) =>
    createBoardSession(
      mode,
      goGame,
      createInitialGoState(mode.boardSize),
      goAiStrategy,
      hooks,
      checkpoint,
    ),
  online: (mode) => mode.kind === "online",
  exitOnline: (mode) => exitOnlineRoom(`${GO_GAME_ID}-${mode.boardSize}`),
});
