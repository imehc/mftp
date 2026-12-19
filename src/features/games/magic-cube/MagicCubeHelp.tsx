import { Trans, useLingui } from "@lingui/react/macro";

import { isMobilePlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { PuzzleTimingUndoHelp } from "../engine/ui/game-help-shared";
import { GameHelpDialog } from "../engine/ui/GameHelpDialog";

export function MagicCubeHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const { t } = useLingui();
  const desktopControls = useDesktopLayout() && !isMobilePlatform();
  return (
    <GameHelpDialog
      name={t`魔方`}
      summary={<Trans>让六个面分别恢复为同一种颜色。</Trans>}
      open={open}
      onOpenChange={onOpenChange}
      sections={[
        {
          title: <Trans>操作</Trans>,
          paragraphs: desktopControls
            ? [
                <Trans>
                  拖拽面片转层，拖拽空白旋转视角，滚轮或双指缩放；「观察模式」下拖拽魔方同样只旋转视角。
                </Trans>,
                <Trans>
                  聚焦画布后可用 R、L、U、D、F、B 顺时针转面（按住 Shift
                  反向），方向键转视角，Esc
                  取消拖动。也可在「精确转动」中按面和层操作。
                </Trans>,
              ]
            : [
                <Trans>
                  拖拽面片转层，拖拽空白旋转视角，双指缩放；「观察模式」下拖拽魔方同样只旋转视角。也可在「精确转动」中按面和层操作。
                </Trans>,
              ],
        },
        {
          title: <Trans>计时与撤销</Trans>,
          paragraphs: [
            <Trans>
              点击「打乱」开始计时挑战，每次转层（含
              180°）记一步；重置会回到复原状态。
            </Trans>,
            <PuzzleTimingUndoHelp />,
          ],
        },
      ]}
    />
  );
}
