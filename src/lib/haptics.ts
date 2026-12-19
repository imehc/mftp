import { prefersReducedMotion } from "~/lib/motion";
import { isMobilePlatform } from "~/lib/platform";

export type HapticKind = "selection" | "light" | "success" | "warning";

const PATTERNS: Record<HapticKind, number | number[]> = {
  selection: 6,
  light: 10,
  success: [8, 40, 12],
  warning: [16, 40, 16],
};

/**
 * 移动端轻触觉反馈封装：
 * - 桌面端恒为空操作，零副作用；
 * - 严格尊重 `prefers-reduced-motion: reduce`；
 * - 仅在当前运行时提供 `navigator.vibrate` 时触发，不支持的 WebView 静默跳过。
 */
export function triggerHaptic(kind: HapticKind = "selection"): void {
  if (!isMobilePlatform()) return;
  if (prefersReducedMotion()) return;
  if (
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function"
  ) {
    return;
  }
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // 部分 WebView 在未满足手势激活条件时会抛出异常，忽略即可。
  }
}
