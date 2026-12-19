import {
  Box3,
  type PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
} from "three";

import {
  type Axis,
  type CubeMove,
  type CubeOrder,
  NORMALS,
  type Vector,
} from "../types";

const axes = [0, 1, 2] as const;
const bounds = new Box3(
  new Vector3().setScalar(-1.5),
  new Vector3().setScalar(1.5),
);
const raycaster = new Raycaster();

export interface CubeHit {
  point: Vector3;
  normal: Vector;
  position: Vector;
  project(point: Vector3): Vector2;
}

/** 只拾取朝向相机的外壳，贴纸之间的黑边也属于可操作区域。 */
export function pickCube(
  camera: PerspectiveCamera,
  rect: DOMRect,
  order: CubeOrder,
  x: number,
  y: number,
): CubeHit | null {
  if (!rect.width || !rect.height) return null;
  raycaster.setFromCamera(
    new Vector2(
      (2 * (x - rect.left)) / rect.width - 1,
      1 - (2 * (y - rect.top)) / rect.height,
    ),
    camera,
  );
  const point = raycaster.ray.intersectBox(bounds, new Vector3());
  if (!point) return null;
  const face = axes.reduce<Axis>(
    (best, axis) =>
      Math.abs(point.getComponent(axis)) > Math.abs(point.getComponent(best))
        ? axis
        : best,
    0,
  );
  const position = axes.map((axis) =>
    Math.max(
      0,
      Math.min(
        order - 1,
        Math.floor(((point.getComponent(axis) + 1.5) * order) / 3),
      ),
    ),
  ) as Vector;
  return {
    point,
    position,
    normal: NORMALS[2 * face + (point.getComponent(face) < 0 ? 1 : 0)],
    project(vector) {
      const p = vector.clone().project(camera);
      return new Vector2((p.x * rect.width) / 2, (-p.y * rect.height) / 2);
    },
  };
}

/** 沿触点所在面的行列选轴。直接用角块绕轴的切线会混入离开面的深度分量。 */
export function lockCubeDrag(hit: CubeHit, delta: Vector2) {
  const length = delta.length();
  if (length < 6) return null;
  const { point, normal, project } = hit;
  const start = project(point);
  const candidates = axes
    .filter((axis) => !normal[axis])
    .map((axis) => {
      const rotation = new Vector3().setComponent(axis, 1);
      const alongFace = rotation.clone().cross(new Vector3(...normal));
      const direction = project(point.clone().addScaledVector(alongFace, 0.1))
        .sub(start)
        .normalize();
      return {
        axis,
        rotation,
        direction,
        score: Math.abs(direction.dot(delta)),
      };
    })
    .sort((a, b) => b.score - a.score);
  const [best, other] = candidates;
  if (best.score < length * 0.55 || best.score - other.score < 1.5) return null;
  const move: CubeMove = {
    axis: best.axis,
    layer: hit.position[best.axis],
    turns: 1,
  };

  // 锁轴时一次性采样正反两段投影弧长。接近轮廓时限制灵敏度，避免轻拖就翻面。
  const step = Math.PI / 24;
  const radius = Math.max(
    ...axes.map((axis) => {
      const offset = new Vector3().setComponent(axis, 0.1);
      return project(point.clone().add(offset)).distanceTo(start) * 15;
    }),
  );

  function arc(sign: number) {
    const lengths = [0];
    let previous = start;
    for (let i = 1; i <= 12; i++) {
      const next = project(
        point.clone().applyAxisAngle(best.rotation, sign * i * step),
      );
      lengths.push(
        lengths[i - 1] +
          Math.max(previous.distanceTo(next), radius * step * 0.7),
      );
      previous = next;
    }
    return lengths;
  }

  const positive = arc(1),
    negative = arc(-1);
  return {
    move,
    angle(offset: Vector2) {
      const distance = offset.dot(best.direction);
      const lengths = distance < 0 ? negative : positive;
      const d = Math.abs(distance);
      let i = 1;
      while (i < lengths.length - 1 && lengths[i] < d) i++;
      const fraction = Math.min(
        1,
        (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]),
      );
      // 接近一整面时逐渐减速，最后一段留给松手吸附。
      const angle = (i - 1 + fraction) * step;
      const resistance = Math.max(0, angle - Math.PI / 3);
      return (
        Math.sign(distance) *
        (angle - (resistance * resistance) / (Math.PI / 3))
      );
    },
  };
}
