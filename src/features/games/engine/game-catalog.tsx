import { Trans } from "@lingui/react/macro";
import {
  ChessKnight,
  Circle,
  CircleDot,
  Crown,
  Cuboid,
  Flag,
  Grid3x3,
} from "lucide-react";

/** 历史与开局共用轻量元数据，不能在这里导入渲染器或运行中的会话。 */
export const GAME_CATALOG = [
  { id: "billiards", title: <Trans>台球</Trans>, icon: CircleDot },
  { id: "gomoku", title: <Trans>五子棋</Trans>, icon: Circle },
  { id: "go", title: <Trans>围棋</Trans>, icon: Circle },
  { id: "reversi", title: <Trans>黑白棋</Trans>, icon: Grid3x3 },
  { id: "xiangqi", title: <Trans>象棋</Trans>, icon: Crown },
  { id: "chess", title: <Trans>国际象棋</Trans>, icon: ChessKnight },
  { id: "junqi", title: <Trans>陆战棋</Trans>, icon: Flag },
  { id: "magic-cube", title: <Trans>魔方</Trans>, icon: Cuboid },
  { id: "sliding-puzzle", title: <Trans>数字华容道</Trans>, icon: Grid3x3 },
] as const;

export function gameMetadata(gameId: string) {
  return GAME_CATALOG.find((game) => game.id === gameId);
}
