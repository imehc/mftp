// @vitest-environment happy-dom
import { expect, it } from "vitest";

import { applyMove, createCube, faceMove } from "../engine";
import { createCubeGeometry } from "./geometry";

it("选框跟随拖动层，关闭后预览和松手均隐藏，再开启显示最新转层", () => {
  const cube = createCube(3);
  const geometry = createCubeGeometry(cube);
  const right = faceMove("R", 1, true, 3);
  const top = faceMove("U", 1, true, 3);
  const preview = { move: top, angle: Math.PI / 4 };
  try {
    geometry.update(cube, null, right);
    expect(geometry.outline.position.toArray()).toEqual([1, 0, 0]);
    geometry.update(cube, preview, right);
    expect(geometry.outline.visible).toBe(true);
    expect(geometry.outline.position.toArray()).toEqual([0, 1, 0]);
    geometry.update(cube, preview, null);
    expect(geometry.outline.visible).toBe(false);
    const turned = applyMove(cube, top);
    geometry.update(turned, null, null);
    expect(geometry.outline.visible).toBe(false);
    geometry.update(turned, null, top);
    expect(geometry.outline.visible).toBe(true);
    expect(geometry.outline.position.toArray()).toEqual([0, 1, 0]);
  } finally {
    geometry.dispose();
  }
});
