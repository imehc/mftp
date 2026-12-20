import { Vector2 } from "three";

import { faceMove } from "../engine";
import { type CubeMove, type CubeOrder, type Face, FACES } from "../types";
import { lockCubeDrag } from "./drag";
import type { CubeScene } from "./scene";

export interface CubeInputOptions {
  enabled(): boolean;
  busy(): boolean;
  observe(): boolean;
  order(): CubeOrder;
  turn(move: CubeMove): void;
}

export function installCubeInput(scene: CubeScene, options: CubeInputOptions) {
  const canvas = scene.canvas;
  const pointers = new Map<number, Vector2>();
  const origin = new Vector2();
  const last = new Vector2();
  let hit: ReturnType<CubeScene["pick"]> = null;
  let drag: ReturnType<typeof lockCubeDrag> = null;
  let angle = 0;
  let pinchDistance = 0;
  let pinching = false;

  function cancel(): void {
    const active = [...pointers.keys()];
    pointers.clear();
    for (const id of active)
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    hit = null;
    drag = null;
    angle = 0;
    pinching = false;
    scene.cancel();
    canvas.style.cursor = "grab";
  }

  function down(event: PointerEvent): void {
    if (!options.enabled() || options.busy() || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, new Vector2(event.clientX, event.clientY));
    if (pointers.size > 1) {
      scene.cancel();
      hit = null;
      drag = null;
      angle = 0;
      const [a, b] = [...pointers.values()];
      pinchDistance = a.distanceTo(b);
      pinching = true;
      return;
    }
    origin.set(event.clientX, event.clientY);
    last.copy(origin);
    hit = options.observe() ? null : scene.pick(event.clientX, event.clientY);
    canvas.style.cursor = "grabbing";
  }

  function updateDrag(point: Vector2) {
    if (!hit) return;
    const delta = point.clone().sub(origin);
    drag ??= lockCubeDrag(hit, delta);
    if (!drag) return;
    angle = drag.angle(delta);
    scene.preview(drag.move, angle);
  }

  function moving(event: PointerEvent): void {
    if (!options.enabled()) {
      if (pointers.size) cancel();
      return;
    }
    if (!pointers.has(event.pointerId)) {
      canvas.style.cursor =
        !options.observe() &&
        !options.busy() &&
        scene.pick(event.clientX, event.clientY)
          ? "pointer"
          : "grab";
      return;
    }
    const point = new Vector2(event.clientX, event.clientY);
    pointers.set(event.pointerId, point);
    if (pinching) {
      if (pointers.size < 2) return;
      const [a, b] = [...pointers.values()];
      const distance = a.distanceTo(b);
      if (distance > 0 && pinchDistance > 0)
        scene.zoom(pinchDistance / distance);
      pinchDistance = distance;
      return;
    }
    if (!hit) {
      scene.orbit(point.x - last.x, point.y - last.y);
      last.copy(point);
      return;
    }
    updateDrag(point);
  }

  function up(event: PointerEvent): void {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (canvas.hasPointerCapture(event.pointerId))
      canvas.releasePointerCapture(event.pointerId);
    if (pinching) {
      if (!pointers.size) cancel();
      return;
    }
    if (!options.enabled() || options.busy() || (hit && options.observe())) {
      cancel();
      return;
    }
    // 松手事件可能比最后一帧移动更早送达，回拖、反向都按最终位置结算。
    updateDrag(new Vector2(event.clientX, event.clientY));
    const current = drag;
    drag = null;
    hit = null;
    if (current && Math.abs(angle) >= Math.PI / 6) {
      options.turn({ ...current.move, turns: angle > 0 ? 1 : -1 });
    } else if (current) scene.cancel(true);
    angle = 0;
    canvas.style.cursor = "grab";
  }

  function wheel(event: WheelEvent): void {
    if (!options.enabled()) return;
    event.preventDefault();
    if (!pointers.size) scene.zoom(Math.exp(event.deltaY * 0.001));
  }

  function key(event: KeyboardEvent): void {
    if (!options.enabled() || event.ctrlKey || event.metaKey || event.altKey)
      return;
    if (event.key === "Escape") {
      cancel();
      return;
    }
    if (pointers.size) return;
    if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      scene.orbit(
        event.key === "ArrowLeft" ? -15 : event.key === "ArrowRight" ? 15 : 0,
        event.key === "ArrowUp" ? 15 : event.key === "ArrowDown" ? -15 : 0,
      );
      return;
    }
    const face = event.key.toUpperCase() as Face;
    if (FACES.includes(face)) {
      event.preventDefault();
      options.turn(faceMove(face, 1, !event.shiftKey, options.order()));
    }
  }

  const interrupted = () => cancel();

  const lostCapture = (event: PointerEvent) => {
    if (pointers.has(event.pointerId)) cancel();
  };

  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", moving);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", interrupted);
  canvas.addEventListener("lostpointercapture", lostCapture);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("keydown", key);
  window.addEventListener("blur", interrupted);
  return {
    cancel,
    dispose() {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", moving);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", interrupted);
      canvas.removeEventListener("lostpointercapture", lostCapture);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("keydown", key);
      window.removeEventListener("blur", interrupted);
      cancel();
    },
  };
}
