import { describe, expect, it } from "vitest";

import { computeDialogOriginOffset } from "./motion";

describe("弹窗源点偏移计算", () => {
  const centeredPanel = { left: 360, top: 220, width: 400, height: 300 };

  it("无触发源或弹窗尺寸无效时回退为居中轻缩放", () => {
    expect(computeDialogOriginOffset(null, centeredPanel)).toEqual({
      offsetX: 0,
      offsetY: 10,
      scale: 0.92,
      transformOrigin: "50% 50%",
    });
    expect(
      computeDialogOriginOffset(
        { left: 100, top: 100, width: 80, height: 32 },
        { left: 0, top: 0, width: 0, height: 0 },
      ),
    ).toEqual({
      offsetX: 0,
      offsetY: 10,
      scale: 0.92,
      transformOrigin: "50% 50%",
    });
  });

  it("按触发按钮相对弹窗中心的方位输出有界阻尼直线位移", () => {
    const topLeftButton = { left: 160, top: 170, width: 80, height: 32 };
    const result = computeDialogOriginOffset(topLeftButton, centeredPanel);

    // 触发中心 (200, 186)，弹窗中心 (560, 370)，差值 (-360, -184) -> 55% 阻尼 (-198, -101)
    expect(result.offsetX).toBe(-198);
    expect(result.offsetY).toBe(-101);
    expect(result.scale).toBe(0.74);
    expect(result.transformOrigin).toBe("50% 50%");
  });

  it("跨大屏远端角落按钮会被夹紧在安全位移区间内", () => {
    const farBottomRightButton = {
      left: 2200,
      top: 1400,
      width: 100,
      height: 36,
    };
    const result = computeDialogOriginOffset(
      farBottomRightButton,
      centeredPanel,
    );

    expect(result.offsetX).toBe(240);
    expect(result.offsetY).toBe(180);
    expect(result.transformOrigin).toBe("50% 50%");
  });
});
