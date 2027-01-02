import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
} from "react";

import { useLiquidMaterialEffects } from "../MaterialEffects";

export interface LiquidSwitchInteraction {
  pressed: boolean;
  position: number | null;
  invalidate: () => void;
}

interface SwitchDrag {
  id: number;
  root: HTMLButtonElement;
  startX: number;
  startPosition: number;
  travel: number;
  moved: boolean;
  trail: { x: number; t: number }[];
}

// 与固定上游 Switch 的轨道、拇指和甩动判定保持一致。
const FLICK = { speed: 0.11, window: 80 };
const TRAVEL_RATIO = (137 - 81 - (60 - 51)) / 60;

function release(
  drag: RefObject<SwitchDrag | null>,
  interaction: RefObject<LiquidSwitchInteraction>,
) {
  const current = drag.current;
  drag.current = null;
  interaction.current.pressed = false;
  interaction.current.position = null;
  interaction.current.invalidate();
  if (current?.root.hasPointerCapture?.(current.id)) {
    current.root.releasePointerCapture(current.id);
  }
}

/** 只桥接液态拖动；状态和表单仍由原 Radix 节点持有。 */
export function useLiquidSwitchDrag(disabled = false) {
  const active = useLiquidMaterialEffects();
  const drag = useRef<SwitchDrag | null>(null);
  const suppressedClick = useRef<number | null>(null);
  const interaction = useRef<LiquidSwitchInteraction>({
    pressed: false,
    position: null,
    invalidate: () => {},
  });

  useEffect(() => {
    const cancel = () => {
      if (drag.current) suppressedClick.current = drag.current.id;
      release(drag, interaction);
    };

    if (!active || disabled) cancel();
    const blur = cancel;
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("blur", blur);
      cancel();
    };
  }, [active, disabled]);

  function subscribeInvalidate(invalidate: () => void) {
    interaction.current.invalidate = invalidate;
    return () => {
      if (interaction.current.invalidate === invalidate) {
        interaction.current.invalidate = () => {};
      }
    };
  }

  function pointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || drag.current) return;
    suppressedClick.current = null;
    if (!active || disabled) return;
    const root = event.currentTarget;
    const rect = root.getBoundingClientRect();
    const x = event.clientX - rect.left;
    drag.current = {
      id: event.pointerId,
      root,
      startX: x,
      startPosition: root.getAttribute("aria-checked") === "true" ? 1 : 0,
      travel: rect.height * TRAVEL_RATIO,
      moved: false,
      trail: [{ x, t: event.timeStamp }],
    };
    root.setPointerCapture?.(event.pointerId);
    interaction.current.pressed = true;
    interaction.current.invalidate();
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    const x = event.clientX - current.root.getBoundingClientRect().left;
    current.trail.push({ x, t: event.timeStamp });
    while (
      current.trail.length > 2 &&
      event.timeStamp - current.trail[0].t > FLICK.window
    ) {
      current.trail.shift();
    }
    const dx = x - current.startX;
    if (!current.moved && Math.abs(dx) < 3) return;
    current.moved = true;
    interaction.current.position = Math.max(
      0,
      Math.min(1, current.startPosition + dx / current.travel),
    );
    interaction.current.invalidate();
  }

  function pointerEnd(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    const cancelled =
      event.type !== "pointerup" ||
      event.defaultPrevented ||
      disabled ||
      !active;
    const first = current.trail[0];
    const span = event.timeStamp - first.t;
    const x = event.clientX - current.root.getBoundingClientRect().left;
    const speed =
      span > 0 && span <= FLICK.window * 2 ? (x - first.x) / span : 0;
    const next =
      Math.abs(speed) >= FLICK.speed
        ? speed > 0
        : (interaction.current.position ?? current.startPosition) > 0.5;
    // 普通点按交给原 click；拖动和取消后屏蔽同一指针的兼容 click。
    if (current.moved || cancelled) suppressedClick.current = current.id;
    release(drag, interaction);
    if (
      !cancelled &&
      current.moved &&
      next !== (current.root.getAttribute("aria-checked") === "true")
    ) {
      current.root.click();
    }
  }

  function consumeClick(event: MouseEvent<HTMLButtonElement>) {
    if (suppressedClick.current === null || event.detail === 0) return false;
    const pointerId = (event.nativeEvent as globalThis.PointerEvent).pointerId;
    if (pointerId !== undefined && pointerId !== suppressedClick.current)
      return false;
    suppressedClick.current = null;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  return {
    active,
    interaction,
    subscribeInvalidate,
    pointerDown,
    pointerMove,
    pointerEnd,
    consumeClick,
  };
}
