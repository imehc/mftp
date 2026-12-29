/** 透镜已提交拖动选择后，阻止触屏浏览器再向起点发送一组兼容鼠标事件。 */
export function guardLensTouchClick(root: HTMLElement) {
  let touch: { id: number; x: number; y: number; moved: boolean } | null = null;
  let suppressUntil = 0;

  const down = (event: PointerEvent) => {
    suppressUntil = 0;
    if (event.pointerType !== "touch" || touch) return;
    touch = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
  };

  const move = (event: PointerEvent) => {
    if (!touch || event.pointerId !== touch.id) return;
    if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) >= 4)
      touch.moved = true;
  };

  const up = (event: PointerEvent) => {
    if (!touch || event.pointerId !== touch.id) return;
    if (event.type === "pointerup" && touch.moved)
      suppressUntil = performance.now() + 500;
    touch = null;
  };

  const end = (event: TouchEvent) => {
    if (performance.now() < suppressUntil && event.cancelable)
      event.preventDefault();
  };

  const mouse = (event: MouseEvent) => {
    // 官方透镜的合成 mousedown/click 负责提交；键盘 click 的 detail 为 0。
    if (
      !event.isTrusted ||
      event.detail === 0 ||
      performance.now() >= suppressUntil
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  root.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
  root.addEventListener("touchend", end, { passive: false });
  root.addEventListener("mousedown", mouse, true);
  root.addEventListener("click", mouse, true);
  return () => {
    root.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    root.removeEventListener("touchend", end);
    root.removeEventListener("mousedown", mouse, true);
    root.removeEventListener("click", mouse, true);
  };
}
