import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { BilliardsMatchContext } from "../billiards-match-view-types";
import { createNineBallState } from "../rules/nine-ball";
import { createInitialState } from "../rules/rules";
import { createSnookerState } from "../rules/snooker";
import type { BilliardsState } from "../types";
import { BilliardsInfo } from "./BilliardsInfo";
import { BilliardsScoreBar } from "./BilliardsScoreBar";

const i18n = setupI18n({ locale: "zh-CN", messages: { "zh-CN": {} } });

function render(state: BilliardsState) {
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <BilliardsScoreBar
        match={
          {
            state,
            mode: { kind: "hotseat" },
            snapshot: { activeSeat: state.turnSeat },
          } as BilliardsMatchContext
        }
        aiThinking={false}
        desktop={false}
      />
    </I18nProvider>,
  );
}

describe("台球常驻目标信息", () => {
  it("分组后显示双方剩余球及数量，黑八不混入组内计数", () => {
    const state = createInitialState("eight-ball", 0);
    state.groups = ["solids", "stripes"];
    state.openTable = false;
    state.balls.find((ball) => ball.id === 1)!.potted = true;
    const html = render(state);
    expect(html).toContain("剩余 6 球");
    expect(html).toContain("剩余 7 球");
    expect(html).not.toContain("1 号球，已进球");
    expect(html).toContain("15 号球，未进球");
    expect(html).not.toContain("8 号球");
  });

  it("清完本组后显示黑八目标，对方球组仍完整", () => {
    const state = createInitialState("eight-ball", 0);
    state.groups = ["solids", "stripes"];
    state.openTable = false;
    state.balls.forEach((ball) => {
      if (ball.id > 0 && ball.id < 8) ball.potted = true;
    });
    const html = render(state);
    expect(html).toContain("剩余 0 球");
    expect(html).toContain("8 号球，未进球");
    expect(html).toContain("9 号球，未进球");
  });

  it("开放台面不猜测球组，九球显示当前最小目标", () => {
    expect(render(createInitialState("eight-ball", 0))).toContain("未分组");
    const state = createNineBallState(0, 1);
    state.balls.find((ball) => ball.id === 1)!.potted = true;
    const html = render(state);
    expect(html).toContain("台面剩余 8 球");
    expect(html).toContain("2 号球，未进球");
    expect(html).not.toContain("1 号球，已进球");
  });

  it("仅斯诺克状态栏保留单行比分，详细游戏信息不变", () => {
    const state = createSnookerState(6, 0, 1);
    state.currentBreak = 8;
    state.scores = [8, 0];
    const html = render(state);
    expect(html).not.toContain("红球");
    expect(html).not.toContain("单杆");
    expect(html).not.toContain('role="img"');
    expect(html).toContain('class="sr-only">8</span>');
    const info = renderToStaticMarkup(
      <I18nProvider i18n={i18n}>
        <BilliardsInfo
          state={state}
          mode={{ kind: "hotseat", discipline: "snooker", reds: 6 }}
        />
      </I18nProvider>,
    );
    expect(info).toContain("当前单杆 8");
    expect(info).toContain("剩余 6 颗红球");
    expect(info).toContain("台面余分");
  });

  it("八球和九球结束后收起台面目标与余球信息，保留总杆数", () => {
    const eight = createInitialState("eight-ball", 0);
    eight.openTable = false;
    eight.groups = ["solids", "stripes"];
    const nine = createNineBallState(0, 1);
    for (const initial of [eight, nine]) {
      const html = render({ ...initial, finished: true, shotCount: 12 });
      expect(html).not.toContain("剩余");
      expect(html).not.toContain("目标");
      expect(html).not.toContain('role="img"');
      expect(html).toContain("共 12 杆");
    }
  });
});
