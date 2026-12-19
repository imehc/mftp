import gsap from "gsap";
import type { Container } from "pixi.js";

import type { createSceneMotion } from "../engine/render/scene-motion";
import type { XiangqiMove, XiangqiPiece } from "./types";

interface PieceView {
  container: Container;
  identity: string;
}

/** 只将相邻合法走法映射为同一枚棋子的移动，恢复和翻转不做插值。 */
export function animateXiangqiMove(
  before: readonly (XiangqiPiece | null)[],
  after: readonly (XiangqiPiece | null)[],
  move: XiangqiMove | null,
  pieces: Map<number, PieceView>,
  motion: ReturnType<typeof createSceneMotion>,
  position: (index: number) => { x: number; y: number },
): number | null {
  if (!move || !motion.allowed()) return null;
  const { from, to } = move;
  const piece = before[from];
  if (
    !piece ||
    after[from] ||
    after[to]?.side !== piece.side ||
    after[to]?.kind !== piece.kind
  )
    return null;
  if (
    before.some(
      (item, index) =>
        index !== from &&
        index !== to &&
        (item?.side !== after[index]?.side ||
          item?.kind !== after[index]?.kind),
    )
  )
    return null;
  const moving = pieces.get(from);
  if (!moving) return null;
  const captured = pieces.get(to);
  if (captured) {
    gsap.killTweensOf(captured.container.position);
    motion.track(
      gsap.to(captured.container, {
        alpha: 0,
        duration: 0.14,
        delay: 0.1,
        onComplete: () => captured.container.destroy({ children: true }),
      }),
    );
  }
  pieces.delete(from);
  pieces.set(to, moving);
  moving.container.parent?.setChildIndex(
    moving.container,
    moving.container.parent.children.length - 1,
  );
  motion.track(
    gsap.to(moving.container.position, {
      ...position(to),
      duration: 0.22,
      ease: "power3.out",
      overwrite: true,
    }),
  );
  return to;
}
