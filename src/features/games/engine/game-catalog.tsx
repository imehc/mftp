import { Trans } from "@lingui/react/macro";
import {
  ChessKnight,
  Circle,
  CircleDot,
  Contrast,
  Crown,
  Cuboid,
  Flag,
  Grid2x2,
  Grid3x3,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

export type GameCategory = "board" | "sports" | "puzzle";

export type GameCapability = "ai" | "hotseat" | "online" | "practice" | "solo";

export interface GameCatalogEntry {
  readonly id:
    | "billiards"
    | "gomoku"
    | "go"
    | "reversi"
    | "xiangqi"
    | "chess"
    | "junqi"
    | "magic-cube"
    | "sliding-puzzle";
  readonly category: GameCategory;
  readonly title: ReactNode;
  readonly tagline: ReactNode;
  readonly icon: LucideIcon;
  readonly capabilities: readonly GameCapability[];
}

export const GAME_CATEGORY_ORDER: readonly GameCategory[] = [
  "board",
  "sports",
  "puzzle",
];

export const GAME_CATEGORY_LABELS: Record<GameCategory, ReactNode> = {
  board: <Trans>棋类对弈</Trans>,
  sports: <Trans>台球竞技</Trans>,
  puzzle: <Trans>单人谜题</Trans>,
};

export const GAME_CAPABILITY_LABELS: Record<GameCapability, ReactNode> = {
  ai: <Trans>人机</Trans>,
  hotseat: <Trans>双人</Trans>,
  online: <Trans>联机</Trans>,
  practice: <Trans>练习</Trans>,
  solo: <Trans>单人计时</Trans>,
};

/** 历史、大厅与开局共用轻量元数据真相源，禁止导入渲染器或运行中的会话。 */
export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    id: "gomoku",
    category: "board",
    title: <Trans>五子棋</Trans>,
    tagline: <Trans>人机对弈、同屏双人与局域网房间</Trans>,
    icon: Grid2x2,
    capabilities: ["ai", "hotseat", "online"],
  },
  {
    id: "go",
    category: "board",
    title: <Trans>围棋</Trans>,
    tagline: <Trans>9 / 13 / 19 路棋盘与完整复盘回放</Trans>,
    icon: Circle,
    capabilities: ["ai", "hotseat", "online"],
  },
  {
    id: "reversi",
    category: "board",
    title: <Trans comment="小游戏名称，标准八乘八翻转棋">黑白棋</Trans>,
    tagline: <Trans>经典 8×8 翻转棋对局</Trans>,
    icon: Contrast,
    capabilities: ["ai", "hotseat", "online"],
  },
  {
    id: "xiangqi",
    category: "board",
    title: <Trans>中国象棋</Trans>,
    tagline: <Trans>楚河汉界棋盘与 AI 博弈</Trans>,
    icon: Crown,
    capabilities: ["ai", "hotseat", "online"],
  },
  {
    id: "chess",
    category: "board",
    title: <Trans>国际象棋</Trans>,
    tagline: <Trans>标准国际象棋规则与立体视角</Trans>,
    icon: ChessKnight,
    capabilities: ["ai", "hotseat", "online"],
  },
  {
    id: "junqi",
    category: "board",
    title: <Trans>陆战棋</Trans>,
    tagline: <Trans>明棋、暗棋与翻棋布阵博弈</Trans>,
    icon: Flag,
    capabilities: ["ai", "online"],
  },
  {
    id: "billiards",
    category: "sports",
    title: <Trans>台球</Trans>,
    tagline: <Trans>八球、九球与斯诺克物理对战</Trans>,
    icon: CircleDot,
    capabilities: ["ai", "hotseat", "practice"],
  },
  {
    id: "magic-cube",
    category: "puzzle",
    title: <Trans comment="小游戏名称，指可转动的多阶立方体谜题">魔方</Trans>,
    tagline: <Trans>2–7 阶三维立方体自由转动与计时挑战</Trans>,
    icon: Cuboid,
    capabilities: ["solo"],
  },
  {
    id: "sliding-puzzle",
    category: "puzzle",
    title: (
      <Trans comment="小游戏名，滑动数字方块填入空位并排序">数字华容道</Trans>
    ),
    tagline: <Trans>3×3 至 5×5 经典数字滑块拼图挑战</Trans>,
    icon: Grid3x3,
    capabilities: ["solo"],
  },
];

export function gameMetadata(gameId: string): GameCatalogEntry | undefined {
  return GAME_CATALOG.find((game) => game.id === gameId);
}
