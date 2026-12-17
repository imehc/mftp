import { Trans, useLingui } from "@lingui/react/macro";

import { BoardUndoHelp } from "../engine/ui/game-help-shared";
import { GameHelpDialog } from "../engine/ui/GameHelpDialog";

export function ReversiHelp() {
  const { t } = useLingui();
  return (
    <GameHelpDialog
      name={t`黑白棋`}
      summary={<Trans>黑棋先行，结束时棋子更多的一方获胜。</Trans>}
      sections={[
        {
          title: <Trans>规则</Trans>,
          paragraphs: [
            <Trans>
              在标记的空格落子，沿横、竖或斜线夹住对方棋子并全部翻为己方颜色。
            </Trans>,
            <Trans>
              无合法落点时自动跳过；双方都无法落子时终局，子多者胜。
            </Trans>,
          ],
        },
        {
          title: <Trans>操作与悔棋</Trans>,
          paragraphs: [
            <Trans>点击标记的空格落子，也可用方向键与回车/空格操作。</Trans>,
            <BoardUndoHelp />,
          ],
        },
      ]}
    />
  );
}
