import { Trans, useLingui } from "@lingui/react/macro";

import { isMobilePlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { BoardFlipHelp, BoardUndoHelp } from "../engine/ui/game-help-shared";
import { GameHelpDialog } from "../engine/ui/GameHelpDialog";

export function ChessHelp() {
  const { t } = useLingui();
  const desktopControls = useDesktopLayout() && !isMobilePlatform();
  return (
    <GameHelpDialog
      name={t`国际象棋`}
      summary={<Trans>白方先行。将死对方国王获胜，国王不能被吃掉。</Trans>}
      sections={[
        {
          title: <Trans>特殊走法</Trans>,
          paragraphs: [
            <Trans>
              支持王车易位、吃过路兵和兵的升变（可选后、车、象、马）。易位不能穿过受攻击格。
            </Trans>,
          ],
        },
        {
          title: <Trans>胜负与和棋</Trans>,
          paragraphs: [
            <Trans>
              将死对方国王获胜；逼和或子力不足自动和棋。三次重复或五十步无动兵吃子可申领和棋，五次重复或七十五步自动和棋。
            </Trans>,
          ],
        },
        {
          title: <Trans>操作与悔棋</Trans>,
          paragraphs: [
            desktopControls ? (
              <Trans>
                点击或拖动棋子走棋，支持方向键与回车/空格。游戏信息里可切换立体视角与俯视。
              </Trans>
            ) : (
              <Trans>
                点击棋子与目标格走棋，更多菜单中可切换立体视角与俯视。
              </Trans>
            ),
            <BoardFlipHelp />,
            <BoardUndoHelp />,
          ],
        },
      ]}
    />
  );
}
