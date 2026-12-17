import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { z } from "zod";

import { resultNames } from "../chess/labels";
import { formatGameTime } from "../engine/format-game-time";
import { gameMetadata } from "../engine/game-catalog";
import type { GameHistoryRecord } from "../engine/storage/history";
import { historyModeLabel } from "../engine/storage/history-labels";
import { KOMI } from "../go/types";
import { REASON_LABELS } from "../junqi/labels";
import { resultReasonLabel } from "../xiangqi/labels";

const count = z.number().int().nonnegative();
const side = z.union([z.literal(0), z.literal(1)]);
const match = z.object({
  mode: z.string(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  winnerSeat: side.nullable(),
  localSeat: side.optional(),
  moves: count,
});
const gameRecord = <T extends string, S extends z.ZodType>(
  gameId: T,
  payload: S,
) => z.object({ gameId: z.literal(gameId), payload });
const summarySchema = z.discriminatedUnion("gameId", [
  gameRecord("gomoku", match),
  gameRecord(
    "go",
    match.extend({
      boardSize: count,
      score: z.tuple([z.number(), z.number()]).optional(),
    }),
  ),
  gameRecord("reversi", match.extend({ black: count, white: count })),
  gameRecord("chess", match.extend({ result: z.string().optional() })),
  gameRecord("xiangqi", match.extend({ reason: z.string().optional() })),
  gameRecord(
    "junqi",
    z.object({
      mode: z.string(),
      variant: z.enum(["open", "hidden", "flip"]),
      winner: side.nullable(),
      localSide: side.nullable(),
      moves: count,
      reason: z.string().optional(),
    }),
  ),
  gameRecord(
    "billiards",
    z.object({
      mode: z.string(),
      discipline: z.enum(["eight-ball", "nine-ball", "snooker"]).optional(),
      difficulty: z.enum(["easy", "medium", "hard"]).optional(),
      winnerSeat: side.nullable(),
      shots: count,
      reds: count.optional(),
      scores: z.array(z.number()).length(2).optional(),
      highestBreaks: z.array(count).length(2).optional(),
      fouls: z.array(count).length(2).optional(),
    }),
  ),
  gameRecord(
    "sliding-puzzle",
    z.object({
      size: count,
      elapsedMs: z.number().nonnegative(),
      moves: count,
      assisted: z.boolean(),
    }),
  ),
  gameRecord(
    "magic-cube",
    z.object({
      order: count,
      elapsedMs: z.number().nonnegative(),
      moves: count,
      assisted: z.boolean(),
    }),
  ),
]);

export interface HistoryCells {
  title?: ReactNode;
  details: ReactNode;
  result: ReactNode;
  metric?: ReactNode;
  tone?: "success" | "muted" | "neutral";
  facts?: { label: ReactNode; value: ReactNode }[];
}

function winnerResult(
  mode: string,
  winner: number | null,
  local?: number | null,
) {
  if (winner === null) return <Trans>和棋</Trans>;
  if ((mode === "ai" && local !== null) || (mode === "online" && local != null))
    return winner === (local ?? 0) ? <Trans>胜利</Trans> : <Trans>落败</Trans>;
  return winner === 0 ? <Trans>玩家 1 胜</Trans> : <Trans>玩家 2 胜</Trans>;
}

export function billiardsDisciplineLabel(discipline?: string) {
  return discipline === "snooker" ? (
    <Trans>斯诺克</Trans>
  ) : discipline === "nine-ball" ? (
    <Trans>美式九球</Trans>
  ) : (
    <Trans>中式八球</Trans>
  );
}

export function junqiVariantLabel(variant: string) {
  return variant === "hidden" ? (
    <Trans>双人暗棋</Trans>
  ) : variant === "flip" ? (
    <Trans>翻棋</Trans>
  ) : (
    <Trans>双人明棋</Trans>
  );
}

/** 只读结果摘要；旧记录缺少的字段不推算，不从存档补出过程。 */
export function summarizeHistory(record: GameHistoryRecord): HistoryCells {
  const title = gameMetadata(record.gameId)?.title ?? <Trans>其他游戏</Trans>;
  const parsed = summarySchema.safeParse(record);
  if (!parsed.success)
    return {
      title,
      result: <Trans>结果摘要</Trans>,
      details: <Trans>这条记录的信息不完整。</Trans>,
      facts: [],
    };
  const entry = parsed.data;
  if (entry.gameId === "magic-cube" || entry.gameId === "sliding-puzzle") {
    const p = entry.payload;
    const order =
      entry.gameId === "magic-cube" ? entry.payload.order : undefined;
    return {
      title,
      result: <Trans>已完成</Trans>,
      tone: "success",
      metric: formatGameTime(p.elapsedMs),
      details: (
        <>
          {entry.gameId === "magic-cube" ? (
            <Trans comment="魔方阶数，每条边的小块数量">{order} 阶</Trans>
          ) : (
            <>
              {entry.payload.size} × {entry.payload.size}
            </>
          )}{" "}
          · <Plural value={p.moves} other="# 步" />
          {p.assisted ? (
            <>
              {" "}
              · <Trans>使用过撤销</Trans>
            </>
          ) : null}
        </>
      ),
      facts: [
        { label: <Trans>用时</Trans>, value: formatGameTime(p.elapsedMs) },
        { label: <Trans>步数</Trans>, value: p.moves },
        {
          label: <Trans>辅助</Trans>,
          value: p.assisted ? (
            <Trans>使用过撤销</Trans>
          ) : (
            <Trans>未使用撤销</Trans>
          ),
        },
      ],
    };
  }
  if (entry.gameId === "billiards") {
    const p = entry.payload;
    const reds = p.reds;
    const formatPair = (values: number[]) =>
      p.mode === "practice" ? String(values[0]) : values.join(" : ");
    return {
      title: billiardsDisciplineLabel(p.discipline),
      result:
        p.mode === "practice" ? (
          <Trans>清台</Trans>
        ) : (
          winnerResult(p.mode, p.winnerSeat, 0)
        ),
      tone:
        p.mode === "practice" || (p.mode === "ai" && p.winnerSeat === 0)
          ? "success"
          : "neutral",
      metric: p.scores ? (
        formatPair(p.scores)
      ) : (
        <Plural value={p.shots} other="# 杆" />
      ),
      details: (
        <>
          {p.mode === "practice" ? (
            <Trans>练习</Trans>
          ) : (
            historyModeLabel(p as Parameters<typeof historyModeLabel>[0])
          )}
          {p.discipline === "snooker" && p.reds ? (
            <>
              {" "}
              · <Plural value={reds ?? 0} other="# 红球" />
            </>
          ) : null}
          {p.scores ? (
            <>
              {" "}
              · <Plural value={p.shots} other="# 杆" />
            </>
          ) : null}
        </>
      ),
      facts: [
        ...(p.mode !== "practice"
          ? [
              {
                label: <Trans>对阵顺序</Trans>,
                value:
                  p.mode === "ai" ? (
                    <Trans>你 / 电脑</Trans>
                  ) : (
                    <Trans>玩家 1 / 玩家 2</Trans>
                  ),
              },
            ]
          : []),
        { label: <Trans>总杆数</Trans>, value: p.shots },
        ...(p.scores
          ? [
              {
                label:
                  p.mode === "practice" ? (
                    <Trans>得分</Trans>
                  ) : (
                    <Trans>比分</Trans>
                  ),
                value: formatPair(p.scores),
              },
            ]
          : []),
        ...(p.highestBreaks
          ? [
              {
                label: <Trans>最高单杆</Trans>,
                value: formatPair(p.highestBreaks),
              },
            ]
          : []),
        ...(p.fouls
          ? [
              {
                label:
                  p.mode === "practice" ? (
                    <Trans>犯规</Trans>
                  ) : (
                    <Trans>双方犯规</Trans>
                  ),
                value: formatPair(p.fouls),
              },
            ]
          : []),
      ],
    };
  }
  if (entry.gameId === "junqi") {
    const p = entry.payload;
    return {
      title,
      result: winnerResult(p.mode, p.winner, p.localSide),
      facts: [
        { label: <Trans>总手数</Trans>, value: p.moves },
        ...(p.reason
          ? [
              {
                label: <Trans>结束原因</Trans>,
                value: <EndReason gameId="junqi" reason={p.reason} />,
              },
            ]
          : []),
      ],
      tone:
        p.winner !== null && p.winner === p.localSide ? "success" : "neutral",
      metric: <Plural value={p.moves} other="# 手" />,
      details: (
        <>
          {junqiVariantLabel(p.variant)} ·{" "}
          {p.mode === "online" ? (
            <Trans>联机</Trans>
          ) : p.mode === "ai" ? (
            <Trans>电脑对战</Trans>
          ) : (
            <Trans>已停用模式</Trans>
          )}
        </>
      ),
    };
  }
  const p = entry.payload;
  const black =
    entry.gameId === "go"
      ? entry.payload.score?.[0]
      : entry.gameId === "reversi"
        ? entry.payload.black
        : undefined;
  const white =
    entry.gameId === "go" && entry.payload.score
      ? entry.payload.score[1] + KOMI
      : entry.gameId === "reversi"
        ? entry.payload.white
        : undefined;
  const reason =
    entry.gameId === "chess"
      ? entry.payload.result
      : entry.gameId === "xiangqi"
        ? entry.payload.reason
        : undefined;
  const score =
    entry.gameId === "go" && entry.payload.score ? (
      <Trans>
        黑 {black} : 白 {white}
      </Trans>
    ) : null;
  const metric =
    entry.gameId === "reversi" ? (
      <Trans>
        黑 {black} : 白 {white}
      </Trans>
    ) : entry.gameId === "go" && entry.payload.score ? (
      score
    ) : (
      <Plural value={p.moves} other="# 手" />
    );
  const hasScore =
    entry.gameId === "reversi" ||
    (entry.gameId === "go" && entry.payload.score);
  return {
    title,
    result:
      p.winnerSeat !== null &&
      (p.mode === "hotseat" || (p.mode === "online" && p.localSeat == null)) ? (
        entry.gameId === "xiangqi" ? (
          p.winnerSeat === 0 ? (
            <Trans>红方胜</Trans>
          ) : (
            <Trans>黑方胜</Trans>
          )
        ) : entry.gameId === "chess" ? (
          p.winnerSeat === 0 ? (
            <Trans>白棋胜</Trans>
          ) : (
            <Trans>黑棋胜</Trans>
          )
        ) : p.winnerSeat === 0 ? (
          <Trans>黑棋胜</Trans>
        ) : (
          <Trans>白棋胜</Trans>
        )
      ) : (
        winnerResult(p.mode, p.winnerSeat, p.localSeat)
      ),
    tone:
      p.winnerSeat !== null &&
      (p.mode === "ai" || (p.mode === "online" && p.localSeat != null)) &&
      p.winnerSeat === (p.localSeat ?? 0)
        ? "success"
        : "neutral",
    metric,
    details: (
      <>
        {historyModeLabel(p as Parameters<typeof historyModeLabel>[0])}
        {entry.gameId === "go" ? (
          <>
            {" "}
            · {entry.payload.boardSize} × {entry.payload.boardSize}
          </>
        ) : null}
        {hasScore ? (
          <>
            {" "}
            · <Plural value={p.moves} other="# 手" />
          </>
        ) : null}
      </>
    ),
    facts: [
      ...(reason
        ? [
            {
              label: <Trans>结束原因</Trans>,
              value: <EndReason gameId={entry.gameId} reason={reason} />,
            },
          ]
        : []),
      { label: <Trans>总手数</Trans>, value: p.moves },
      ...(hasScore ? [{ label: <Trans>终局计分</Trans>, value: metric }] : []),
      ...(entry.gameId === "go" && entry.payload.score
        ? [{ label: <Trans>白方贴目</Trans>, value: KOMI }]
        : []),
    ],
  };
}

function EndReason({ gameId, reason }: { gameId: string; reason: string }) {
  const { t } = useLingui();
  if (gameId === "chess" && Object.hasOwn(resultNames, reason))
    return t(resultNames[reason as keyof typeof resultNames]);
  if (gameId === "junqi" && Object.hasOwn(REASON_LABELS, reason))
    return t(REASON_LABELS[reason as keyof typeof REASON_LABELS]);
  if (gameId === "xiangqi")
    return (
      resultReasonLabel(reason as Parameters<typeof resultReasonLabel>[0]) ?? (
        <Trans>其他结束原因</Trans>
      )
    );
  return <Trans>其他结束原因</Trans>;
}
