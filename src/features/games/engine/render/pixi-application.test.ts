import "./pixi-application";

import { WebGLRenderer } from "pixi.js";
import { expect, it, vi } from "vitest";

it("正式包禁止生成动态脚本时仍能创建棋盘渲染器", () => {
  const blocked = vi.fn(() => {
    throw new EvalError("Dynamic code generation disabled");
  });
  vi.stubGlobal("Function", blocked);
  try {
    expect(() => new WebGLRenderer()).not.toThrow();
    expect(blocked).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
