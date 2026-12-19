import { Trans, useLingui } from "@lingui/react/macro";
import type { CSSProperties } from "react";

import { isMobilePlatform } from "~/lib/platform";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { PuzzleTimingUndoHelp } from "../engine/ui/game-help-shared";
import { GameHelpDialog } from "../engine/ui/GameHelpDialog";
import type { PuzzleSize } from "./types";

export function SlidingPuzzleHelp({
  open,
  onOpenChange,
  size,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  size: PuzzleSize;
}) {
  const { t } = useLingui();
  const desktopControls = useDesktopLayout() && !isMobilePlatform();
  return (
    <GameHelpDialog
      name={t`数字华容道`}
      summary={<Trans>将数字按顺序排列，空位留在右下角。</Trans>}
      open={open}
      onOpenChange={onOpenChange}
      sections={[
        {
          title: (
            <Trans comment="数字华容道完成时的数字排列示意">目标排列</Trans>
          ),
          content: (
            <div
              role="img"
              aria-label={t`数字从左到右、从上到下递增，最后一格为空位。`}
              className="sliding-puzzle-target"
              style={{ "--puzzle-size": size } as CSSProperties}
            >
              {Array.from({ length: size * size }, (_, i) => (
                <span key={i} aria-hidden="true">
                  {i === size * size - 1 ? "" : i + 1}
                </span>
              ))}
            </div>
          ),
          paragraphs: [
            desktopControls ? (
              <Trans>
                点击空位相邻数字块将其滑入空位；也可用方向键移动焦点、回车或空格滑动。
              </Trans>
            ) : (
              <Trans>点击或滑动空位相邻数字块将其滑入空位。</Trans>
            ),
          ],
        },
        {
          title: <Trans>计时与撤销</Trans>,
          paragraphs: [
            <Trans>
              「重新开始本局」恢复最初排列并清零计时步数；「打乱」生成新棋盘。
            </Trans>,
            <PuzzleTimingUndoHelp />,
          ],
        },
      ]}
    />
  );
}
