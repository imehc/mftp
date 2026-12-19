import { Trans, useLingui } from "@lingui/react/macro";

import { BoardUndoHelp } from "../engine/ui/game-help-shared";
import { GameHelpDialog } from "../engine/ui/GameHelpDialog";

export function GomokuHelp() {
  const { t } = useLingui();
  return (
    <GameHelpDialog
      name={t`五子棋`}
      summary={<Trans>横、竖或斜线先连成五子的一方获胜。</Trans>}
      sections={[
        {
          title: <Trans>规则</Trans>,
          paragraphs: [
            <Trans>
              15 × 15
              棋盘，黑棋先行。横、竖或斜向连成五子（含长连）即胜，无禁手；填满无人成五为和棋。
            </Trans>,
          ],
        },
        {
          title: <Trans>操作与悔棋</Trans>,
          paragraphs: [<Trans>点击空交叉点落子。</Trans>, <BoardUndoHelp />],
        },
      ]}
    />
  );
}
