import type { Transition } from "motion/react";

/**
 * 用户是否要求操作系统减少动画。
 *
 * 在动画播放时读取而非缓存 —— 该设置可能在应用运行期间改变。
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** 冷静工程风强缓出曲线：起步响应干脆，落点柔和收尾。 */
export const UI_EASE_OUT = [0.22, 1, 0.36, 1] as const;

/** 移动端抽屉与侧栏曲线（对齐 iOS 原生滑轨体感）。 */
export const UI_EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

/** 正面弹窗展开过渡：柔顺的临界阻尼物理感，从点击按钮处自然舒展至屏幕中心。 */
export const DIALOG_SPRING: Transition = {
  x: { type: "spring", duration: 0.34, bounce: 0.06 },
  y: { type: "spring", duration: 0.34, bounce: 0.06 },
  scale: { type: "spring", duration: 0.34, bounce: 0.06 },
  opacity: { duration: 0.18, ease: UI_EASE_OUT },
};

/**
 * 正面弹窗收起过渡：
 * 沿原展开路径顺滑加速缩回按钮（避免强缓出在半空刹停造成悬停残影），
 * 透明度在位移结束前干净归零，确保零残留、零尾帧闪烁。
 */
export const DIALOG_EXIT_TRANSITION: Transition = {
  x: { duration: 0.22, ease: [0.4, 0, 0.2, 1] },
  y: { duration: 0.22, ease: [0.4, 0, 0.2, 1] },
  scale: { duration: 0.22, ease: [0.4, 0, 0.2, 1] },
  opacity: { duration: 0.16, ease: [0.4, 0, 1, 1] },
};

/** 极速居中弹窗过渡（如 ⌘K 命令面板、聚焦模式），零延迟感。 */
export const DIALOG_FOCUS_ENTER_TRANSITION: Transition = {
  duration: 0.14,
  ease: UI_EASE_OUT,
};

export const DIALOG_FOCUS_EXIT_TRANSITION: Transition = {
  duration: 0.11,
  ease: [0.4, 0, 0.2, 1],
};

/** 遮罩层独立淡入/淡出过渡：退场略早于窗口卸载完成，避免毛玻璃尾帧残影。 */
export const OVERLAY_ENTER_TRANSITION: Transition = {
  duration: 0.22,
  ease: UI_EASE_OUT,
};

export const OVERLAY_EXIT_TRANSITION: Transition = {
  duration: 0.16,
  ease: [0.4, 0, 0.2, 1],
};

/** 固定上游 GlassDialog 蒙层：纯暗化，200ms 淡入、150ms 随面板淡出。 */
export const LIQUID_OVERLAY_ENTER_TRANSITION: Transition = {
  duration: 0.2,
  ease: "easeOut",
};

export const LIQUID_OVERLAY_EXIT_TRANSITION: Transition = {
  duration: 0.15,
  ease: "easeOut",
};

/** 移动端底部抽屉（responsive-sheet）进退场过渡。 */
export const DRAWER_ENTER_TRANSITION: Transition = {
  duration: 0.26,
  ease: UI_EASE_DRAWER,
};

export const DRAWER_EXIT_TRANSITION: Transition = {
  duration: 0.18,
  ease: UI_EASE_DRAWER,
};

/** 共享布局指示器（侧栏、底栏、Tabs、Segmented）滑块弹簧。 */
export const INDICATOR_SPRING: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 38,
  mass: 0.75,
};

/** 折叠展开与行内提示条高度过渡。 */
export const COLLAPSE_TRANSITION: Transition = {
  duration: 0.2,
  ease: UI_EASE_OUT,
};

/** 全局浮层（传输坞、迷你播放器、停靠队列）入退场过渡。 */
export const SURFACE_ENTER_TRANSITION: Transition = {
  duration: 0.22,
  ease: UI_EASE_OUT,
};

export const SURFACE_EXIT_TRANSITION: Transition = {
  duration: 0.16,
  ease: UI_EASE_OUT,
};

export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface DialogOriginMotion {
  /** 弹窗入场/退场时的有界水平位移（px）。 */
  offsetX: number;
  /** 弹窗入场/退场时的有界垂直位移（px）。 */
  offsetY: number;
  /** 弹窗初始与退场缩放比例（克制自然，不从 scale(0) 起飞）。 */
  scale: number;
  /** 轻度偏向触发按钮方向的 CSS transform-origin。 */
  transformOrigin: string;
}

/** 源点偏移阻尼系数：清晰贴近按钮展开/收回，同时在大屏跨角时保持舒适不眩晕。 */
const ORIGIN_DAMPING = 0.55;
const MAX_OFFSET_X = 240;
const MAX_OFFSET_Y = 180;
const ORIGIN_SCALE = 0.74;
const CENTER_SCALE = 0.92;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 根据触发按钮与弹窗落点矩形，计算克制自然的展开/收回起点参数。
 *
 * - 无有效触发源（键盘快捷键、系统自动弹窗等）时回退为居中轻缩放；
 * - 有触发源时保持中心轴缩放（50% 50%）配合有界直线位移，确保展开与收回轨迹笔直对称无歪斜。
 */
export function computeDialogOriginOffset(
  triggerRect: RectBox | null,
  panelRect: RectBox | null,
): DialogOriginMotion {
  if (
    !triggerRect ||
    !panelRect ||
    panelRect.width <= 0 ||
    panelRect.height <= 0
  ) {
    return {
      offsetX: 0,
      offsetY: 10,
      scale: CENTER_SCALE,
      transformOrigin: "50% 50%",
    };
  }

  const triggerCenterX = triggerRect.left + triggerRect.width / 2;
  const triggerCenterY = triggerRect.top + triggerRect.height / 2;
  const panelCenterX = panelRect.left + panelRect.width / 2;
  const panelCenterY = panelRect.top + panelRect.height / 2;

  const dx = triggerCenterX - panelCenterX;
  const dy = triggerCenterY - panelCenterY;

  const offsetX = Math.round(
    clamp(dx * ORIGIN_DAMPING, -MAX_OFFSET_X, MAX_OFFSET_X),
  );
  const offsetY = Math.round(
    clamp(dy * ORIGIN_DAMPING, -MAX_OFFSET_Y, MAX_OFFSET_Y),
  );

  return {
    offsetX,
    offsetY,
    scale: ORIGIN_SCALE,
    transformOrigin: "50% 50%",
  };
}
