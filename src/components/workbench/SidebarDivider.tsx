import "./sidebar-divider.css";

import { cn } from "cn";
import {
  type ComponentProps,
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useRef,
} from "react";

interface DividerDrag {
  id: number;
  root: HTMLButtonElement;
  startX: number;
  startY: number;
  collapsed: boolean;
  moved: boolean;
}

/** 工作区分割轨道保留全高细线与中央握柄，交互统一交给 SidebarDivider。 */
export function SidebarDividerRail(
  props: ComponentProps<typeof SidebarDivider>,
) {
  return (
    <div data-slot="sidebar-divider-rail" className="relative w-2 shrink-0">
      <SidebarDivider {...props} />
    </div>
  );
}

/** 点击、键盘和横向拖动共用二态切换，不随拖动连续改变侧栏宽度。 */
export function SidebarDivider({
  collapsed,
  onToggle,
  label,
}: {
  collapsed: boolean;
  onToggle: () => void;
  label: string;
}) {
  const drag = useRef<DividerDrag | null>(null);
  const suppressedClick = useRef<number | null>(null);

  function releaseDrag() {
    const current = drag.current;
    drag.current = null;
    if (current?.root.hasPointerCapture(current.id)) {
      current.root.releasePointerCapture(current.id);
    }
  }

  useEffect(() => {
    function cancel() {
      if (drag.current) suppressedClick.current = drag.current.id;
      releaseDrag();
    }

    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, []);

  function pointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary || drag.current) return;
    suppressedClick.current = null;
    drag.current = {
      id: event.pointerId,
      root: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      collapsed,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    if (
      Math.hypot(
        event.clientX - current.startX,
        event.clientY - current.startY,
      ) >= 6
    ) {
      current.moved = true;
    }
  }

  function pointerEnd(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    const cancelled = event.type !== "pointerup" || event.defaultPrevented;
    if (current.moved || Math.hypot(dx, dy) >= 6 || cancelled) {
      suppressedClick.current = current.id;
    }
    releaseDrag();
    if (
      !cancelled &&
      collapsed === current.collapsed &&
      Math.abs(dx) >= 24 &&
      Math.abs(dx) > Math.abs(dy) * 1.25 &&
      dx < 0 !== collapsed
    ) {
      onToggle();
    }
  }

  function click(event: MouseEvent<HTMLButtonElement>) {
    const pointerId = (event.nativeEvent as globalThis.PointerEvent).pointerId;
    // 拖动后的兼容点击不再反转状态；键盘和辅助技术的点击始终保留。
    if (
      event.detail !== 0 &&
      suppressedClick.current !== null &&
      (pointerId === undefined || pointerId === suppressedClick.current)
    ) {
      suppressedClick.current = null;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onToggle();
  }

  return (
    <button
      type="button"
      data-slot="sidebar-divider"
      data-tauri-drag-region="false"
      aria-expanded={!collapsed}
      aria-label={label}
      title={label}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerEnd}
      onPointerCancel={pointerEnd}
      onLostPointerCapture={pointerEnd}
      onClick={click}
      className={cn(
        "group/divider absolute inset-y-0 -right-1.5 z-20 w-3 touch-pan-y outline-none select-none",
        collapsed ? "cursor-e-resize" : "cursor-w-resize",
      )}
    >
      <span
        aria-hidden
        className="bg-primary/50 group-focus-visible/divider:bg-ring pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 opacity-0 transition-opacity group-hover/divider:opacity-100 group-focus-visible/divider:w-0.5 group-focus-visible/divider:opacity-100 group-active/divider:opacity-100 motion-reduce:transition-none"
      />
    </button>
  );
}
