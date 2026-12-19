import type { RectBox } from "./motion";

interface OriginRecord {
  rect: RectBox;
  timestamp: number;
}

/** 触发按钮与弹窗打开之间的有效关联窗口（覆盖异步准备/菜单关闭回调）。 */
const TRIGGER_ORIGIN_TTL_MS = 450;

const INTERACTIVE_SELECTOR = [
  "button",
  "a",
  '[role="button"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="option"]',
  '[role="tab"]',
  '[data-slot="dialog-trigger"]',
  '[data-slot="alert-dialog-trigger"]',
].join(", ");

let lastOrigin: OriginRecord | null = null;
let trackerRefCount = 0;
let removeGlobalListener: (() => void) | null = null;

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function toRectBox(rect: DOMRect | RectBox): RectBox | null {
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    (rect.width <= 0 && rect.height <= 0)
  ) {
    return null;
  }
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

/** 记录指定触发元素的位置矩形，供随后的弹窗展开读取。 */
export function recordTriggerElement(element: Element | null): RectBox | null {
  if (!element || typeof element.getBoundingClientRect !== "function") {
    return null;
  }
  const box = toRectBox(element.getBoundingClientRect());
  if (!box) return null;
  lastOrigin = { rect: box, timestamp: nowMs() };
  return box;
}

/** 记录指针坐标（当点击对象不是标准交互控件时的兜底锚点）。 */
export function recordTriggerPoint(x: number, y: number): RectBox | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const box: RectBox = { left: x, top: y, width: 0, height: 0 };
  lastOrigin = { rect: box, timestamp: nowMs() };
  return box;
}

/** 读取仍在有效窗口内的最近触发源矩形；不清空以便同次交互派生的弹窗可读。 */
export function peekRecentTriggerOrigin(
  maxAgeMs = TRIGGER_ORIGIN_TTL_MS,
): RectBox | null {
  if (!lastOrigin) return null;
  if (nowMs() - lastOrigin.timestamp > maxAgeMs) {
    lastOrigin = null;
    return null;
  }
  return lastOrigin.rect;
}

/** 消费并返回最近触发源矩形；避免旧点击误关联后续系统自动弹出的弹窗。 */
export function consumeRecentTriggerOrigin(
  maxAgeMs = TRIGGER_ORIGIN_TTL_MS,
): RectBox | null {
  const rect = peekRecentTriggerOrigin(maxAgeMs);
  lastOrigin = null;
  return rect;
}

/** 显式清空已记录的触发源（供键盘快捷键打开或测试重置使用）。 */
export function clearRecentTriggerOrigin(): void {
  lastOrigin = null;
}

/**
 * 安装全局捕获阶段指针源点追踪器（引用计数安全，可重复调用）。
 *
 * 在 `pointerdown` 捕获阶段记录被点击的可交互控件坐标，使所有受控打开的
 * Dialog / AlertDialog 无需修改调用方代码即可自动从点击按钮处展开。
 */
export function installTriggerOriginTracker(): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  trackerRefCount += 1;
  if (!removeGlobalListener) {
    const handlePointerDown = (event: PointerEvent) => {
      // 忽略辅助右键（仅主点击或触摸才记录，避免右键菜单误当弹窗起点）。
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      const interactive = target?.closest(INTERACTIVE_SELECTOR) ?? null;
      if (interactive) {
        recordTriggerElement(interactive);
      } else if (event.clientX > 0 || event.clientY > 0) {
        recordTriggerPoint(event.clientX, event.clientY);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      // 键盘主动触发快捷键时清空残留鼠标源点，确保快捷键打开的弹窗居中展示。
      if (event.metaKey || event.ctrlKey || event.altKey) {
        clearRecentTriggerOrigin();
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    removeGlobalListener = () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
      removeGlobalListener = null;
    };
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    trackerRefCount = Math.max(0, trackerRefCount - 1);
    if (trackerRefCount === 0) {
      removeGlobalListener?.();
    }
  };
}
