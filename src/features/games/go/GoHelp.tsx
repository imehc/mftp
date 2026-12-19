import { Trans, useLingui } from "@lingui/react/macro";

import { BoardUndoHelp } from "../engine/ui/game-help-shared";
import { GameHelpDialog } from "../engine/ui/GameHelpDialog";
import { KOMI } from "./types";

export function GoHelp() {
  const { t } = useLingui();
  return (
    <GameHelpDialog
      name={t`围棋`}
      summary={<Trans>围住更多的地域即为优势，双方停手后按数子计分。</Trans>}
      sections={[
        {
          title: <Trans>棋盘与计分</Trans>,
          paragraphs: [
            <Trans>
              支持 9、13、19
              路棋盘，采用中国规则数子（棋子加纯己方围空，单官不计），白方贴
              {KOMI} 目，无平局。
            </Trans>,
          ],
        },
        {
          title: <Trans>提子与禁着</Trans>,
          paragraphs: [
            <Trans>
              无气之子被提走；禁止自杀，且禁止全局同形再现（单劫不可立即回提）。
            </Trans>,
          ],
        },
        {
          title: <Trans>停手与悔棋</Trans>,
          paragraphs: [
            <Trans>
              双方连续停一手即终局数子（窄屏在更多菜单选择停一手）。
            </Trans>,
            <BoardUndoHelp />,
          ],
        },
      ]}
    />
  );
}
