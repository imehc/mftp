import { Trans } from "@lingui/react/macro";

import { useGameSetup } from "../engine/storage/setup-preferences";
import { BoardModeMenu, GameSelect } from "../engine/ui/BoardModeMenu";
import {
  BOARD_SIZES,
  type BoardSize,
  DEFAULT_BOARD_SIZE,
  GO_GAME_ID,
  type GoMode,
} from "./types";

export function GoModeMenu({
  floating = false,
  onStart,
}: {
  floating?: boolean;
  onStart(mode: GoMode): void;
}) {
  const [preference, update] = useGameSetup(GO_GAME_ID);
  const boardSize = preference.boardSize ?? DEFAULT_BOARD_SIZE;
  return (
    <BoardModeMenu
      gameId={GO_GAME_ID}
      floating={floating}
      onStart={(mode) => onStart({ ...mode, boardSize })}
      options={
        <GameSelect
          label={<Trans>棋盘大小</Trans>}
          value={String(boardSize)}
          onChange={(value) =>
            update({ boardSize: Number(value) as BoardSize })
          }
          options={BOARD_SIZES.map((size) => ({
            value: String(size),
            label: size + " × " + size,
          }))}
        />
      }
    />
  );
}
