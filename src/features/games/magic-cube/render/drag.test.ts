// @vitest-environment happy-dom
import { PerspectiveCamera, Vector2, Vector3 } from "three";
import { expect, it } from "vitest";

import { ORDERS } from "../types";
import { lockCubeDrag, pickCube } from "./drag";

it("从不同视角沿可见面的行列拖动时，始终转动手指按下的那一层", () => {
  const rect = new DOMRect(46, 83, 420, 510);
  const camera = new PerspectiveCamera(36, rect.width / rect.height, 0.1, 60);

  function screen(point: Vector3) {
    const projected = point.clone().project(camera);
    return new Vector2(
      rect.left + ((1 + projected.x) * rect.width) / 2,
      rect.top + ((1 - projected.y) * rect.height) / 2,
    );
  }

  for (const order of ORDERS) {
    for (const zoom of [0.65, 1.65]) {
      for (const side of [-1, 1]) {
        camera.position.set(6 * side, 5, 8 * side).multiplyScalar(zoom);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        const corner = 1.5 - 1.5 / order;
        for (const [point, along, axis, layer, sign] of [
          [
            new Vector3(-corner, corner, 1.5 * side),
            new Vector3(1, 0, 0),
            1,
            order - 1,
            side,
          ],
          [
            new Vector3(1.5 * side, -corner, corner),
            new Vector3(0, 1, 0),
            2,
            order - 1,
            side,
          ],
          [new Vector3(-corner, 1.5, corner), new Vector3(0, 0, 1), 0, 0, 1],
        ] as const) {
          const start = screen(point);
          const hit = pickCube(camera, rect, order, start.x, start.y)!;
          const delta = screen(point.clone().add(along))
            .sub(start)
            .setLength(90);
          const drag = lockCubeDrag(hit, delta)!;
          expect(drag.move).toMatchObject({ axis, layer });
          expect(Math.sign(drag.angle(delta))).toBe(sign);
          expect(Math.sign(drag.angle(delta.clone().negate()))).toBe(-sign);
          expect(drag.angle(new Vector2())).toBe(0);
        }
      }
    }
  }
});

it("面片缝隙按可见面拾取，方向不明确时不抢先选层", () => {
  const camera = new PerspectiveCamera(36, 1, 0.1, 60);
  camera.position.z = 9;
  camera.updateMatrixWorld();
  const hit = pickCube(camera, new DOMRect(0, 0, 400, 400), 4, 200, 200)!;
  expect(hit.normal).toEqual([0, 0, 1]);
  expect(hit.position[2]).toBe(3);
  expect(lockCubeDrag(hit, new Vector2(8, 8))).toBeNull();
});
