import { Trans, useLingui } from "@lingui/react/macro";

import { BoardFlipHelp, BoardUndoHelp } from "../engine/ui/game-help-shared";
import { GameHelpDialog } from "../engine/ui/GameHelpDialog";

export function XiangqiHelp() {
  const { t } = useLingui();
  return (
    <GameHelpDialog
      name={t`中国象棋`}
      summary={<Trans>红方先行，将死或无子可动的一方判负。</Trans>}
      sections={[
        {
          title: <Trans>走法</Trans>,
          paragraphs: [
            <Trans>
              车直行，马走日（蹩腿不可走），象走田不过河（塞眼不可走），士九宫斜行，将帅九宫直行一格，炮隔子吃子，兵过河可横走。将帅不可同列直接照面。
            </Trans>,
          ],
        },
        {
          title: <Trans>胜负与和棋</Trans>,
          paragraphs: [
            <Trans>
              将死、困毙或直接吃掉对方将帅获胜；三次重复局面或连续 60
              回合无吃子自动和棋。
            </Trans>,
          ],
        },
        {
          title: <Trans>操作与悔棋</Trans>,
          paragraphs: [
            <Trans>点击己方棋子，再点击标记落点走棋。</Trans>,
            <BoardFlipHelp />,
            <BoardUndoHelp />,
          ],
        },
      ]}
    />
  );
}
