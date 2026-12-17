import { Plural, Trans } from "@lingui/react/macro";

import {
  billiardsDisciplineLabel,
  junqiVariantLabel,
} from "../../history/history-summary";
import { formatGameTime } from "../format-game-time";
import type { CheckpointSummary } from "../storage/checkpoint-storage";
import { historyModeLabel } from "../storage/history-labels";

/** 格式化单条未完成存档的紧凑摘要（模式、规格与进度），供大厅与恢复弹窗共用。 */
export function CheckpointDetailLine({
  summary,
}: {
  summary: CheckpointSummary;
}) {
  if (summary.gameId === "magic-cube") {
    const order = summary.order;
    return (
      <>
        {order ? <Trans>{order} 阶</Trans> : null}
        {summary.elapsedMs !== undefined ? (
          <span>{formatGameTime(summary.elapsedMs)}</span>
        ) : null}
        <span>
          <Plural value={summary.moveCount} other="# 步" />
        </span>
      </>
    );
  }

  if (summary.gameId === "sliding-puzzle") {
    return (
      <>
        {summary.size ? (
          <span>
            {summary.size} × {summary.size}
          </span>
        ) : null}
        {summary.elapsedMs !== undefined ? (
          <span>{formatGameTime(summary.elapsedMs)}</span>
        ) : null}
        <span>
          <Plural value={summary.moveCount} other="# 步" />
        </span>
      </>
    );
  }

  return (
    <>
      {summary.modeKind ? (
        <span>
          {summary.modeKind === "practice" ? (
            <Trans>练习模式</Trans>
          ) : (
            historyModeLabel({
              mode: summary.modeKind,
              difficulty: summary.difficulty,
            })
          )}
        </span>
      ) : null}
      {summary.discipline ? (
        <span>{billiardsDisciplineLabel(summary.discipline)}</span>
      ) : null}
      {summary.variant ? (
        <span>{junqiVariantLabel(summary.variant)}</span>
      ) : null}
      {summary.boardSize ? (
        <span>
          {summary.boardSize} × {summary.boardSize}
        </span>
      ) : null}
      <span>
        {summary.gameId === "billiards" ? (
          <Plural value={summary.moveCount} other="已打 # 杆" />
        ) : (
          <Plural value={summary.moveCount} other="已下 # 手" />
        )}
      </span>
    </>
  );
}
