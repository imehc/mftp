import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { summarizeHistory } from "./history-summary";

function summary(gameId: string, payload: unknown) {
  const item = summarizeHistory({ id: "test", gameId, payload, finishedAt: 1 });
  return renderToStaticMarkup(
    <I18nProvider
      i18n={setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } })}
    >
      <div>
        {item.title}
        {item.result}
        {item.details}
        {item.metric}
        {item.facts?.map((fact, index) => (
          <span key={index}>
            {fact.label}
            {fact.value}
          </span>
        ))}
      </div>
    </I18nProvider>,
  );
}

it("旧损坏记录保留可读占位，不因一条记录破坏列表", () => {
  expect(summary("gomoku", null)).toContain("这条记录的信息不完整");
  expect(summary("retired-game", {})).toContain("其他游戏");
});

it("围棋计分包括白方贴目，与终局胜负口径一致", () => {
  const text = summary("go", {
    mode: "ai",
    winnerSeat: 1,
    localSeat: 1,
    boardSize: 9,
    moves: 50,
    score: [40, 41],
  });
  expect(text).toContain("胜利");
  expect(text).toContain("48.5");
  expect(text).toContain("白方贴目");
});

it("双人对局显示正确棋色，军棋未知本方时不推算胜负归属", () => {
  expect(
    summary("chess", {
      mode: "hotseat",
      winnerSeat: 0,
      moves: 30,
      result: "checkmate",
    }),
  ).toContain("白棋胜");
  expect(
    summary("xiangqi", {
      mode: "hotseat",
      winnerSeat: 0,
      moves: 30,
      reason: "general-captured",
    }),
  ).toContain("红方胜");
  const unknownSeat = summary("junqi", {
    mode: "ai",
    variant: "flip",
    winner: 0,
    localSide: null,
    moves: 30,
  });
  expect(unknownSeat).not.toContain("胜利");
  expect(unknownSeat).toContain("玩家 1 胜");
});

it("斯诺克显示比分和单杆，谜题显示有效用时及辅助状态", () => {
  const snooker = summary("billiards", {
    mode: "ai",
    discipline: "snooker",
    reds: 6,
    winnerSeat: 0,
    shots: 18,
    scores: [48, 21],
    highestBreaks: [32, 15],
    fouls: [1, 2],
  });
  expect(snooker).toContain("48 : 21");
  expect(snooker).toContain("最高单杆");
  expect(snooker).toContain("32 : 15");
  expect(
    summary("magic-cube", {
      order: 3,
      elapsedMs: 75000,
      moves: 42,
      assisted: true,
    }),
  ).toContain("使用过撤销");
});

it("单人台球练习只展示自己的分数和犯规，不显示双人比分", () => {
  const text = summary("billiards", {
    mode: "practice",
    discipline: "snooker",
    winnerSeat: null,
    shots: 12,
    scores: [30, 0],
    highestBreaks: [20, 0],
    fouls: [1, 0],
  });
  expect(text).toContain("清台");
  expect(text).not.toContain("30 : 0");
  expect(text).not.toContain("双方犯规");
});
