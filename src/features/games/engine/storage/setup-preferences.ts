import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";

const preferenceSchema = z.object({
  mode: z.enum(["ai", "hotseat", "online", "practice"]).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  localSeat: z.union([z.literal(0), z.literal(1)]).optional(),
  boardSize: z.union([z.literal(9), z.literal(13), z.literal(19)]).optional(),
  discipline: z.enum(["eight-ball", "nine-ball", "snooker"]).optional(),
  reds: z.union([z.literal(6), z.literal(10), z.literal(15)]).optional(),
  playerBreaks: z.boolean().optional(),
  variant: z.enum(["open", "hidden", "flip"]).optional(),
  showOutline: z.boolean().optional(),
});

export type GameSetupPreference = z.infer<typeof preferenceSchema>;

const EMPTY: GameSetupPreference = {};
const GAME_IDS = [
  "gomoku",
  "go",
  "reversi",
  "chess",
  "xiangqi",
  "junqi",
  "billiards",
  "magic-cube",
];

export function parseSetupPreferences(value: unknown) {
  const result: Record<string, GameSetupPreference> = {};
  if (!value || typeof value !== "object") return result;
  for (const gameId of GAME_IDS) {
    const parsed = preferenceSchema.safeParse(
      (value as Record<string, unknown>)[gameId],
    );
    if (parsed.success) result[gameId] = parsed.data;
  }
  return result;
}

interface SetupState {
  games: Record<string, GameSetupPreference>;
  update(gameId: string, patch: GameSetupPreference): void;
}

/** 只存游戏的开局和显示偏好，不创建会话或恢复连接。 */
export const useGameSetupStore = create<SetupState>()(
  persist(
    (set) => ({
      games: {},
      update: (gameId, patch) =>
        set((state) => {
          if (!GAME_IDS.includes(gameId)) return state;
          const parsed = preferenceSchema.safeParse({
            ...state.games[gameId],
            ...patch,
          });
          return parsed.success
            ? { games: { ...state.games, [gameId]: parsed.data } }
            : state;
        }),
    }),
    {
      name: "mftp-games-setup",
      version: 1,
      merge: (persisted, current) => ({
        ...current,
        games: parseSetupPreferences(
          (persisted as { games?: unknown } | null)?.games,
        ),
      }),
    },
  ),
);

export function useGameSetup(gameId: string) {
  const preference = useGameSetupStore((state) => state.games[gameId] ?? EMPTY);
  const update = useGameSetupStore((state) => state.update);
  return [
    preference,
    (patch: GameSetupPreference) => update(gameId, patch),
  ] as const;
}
