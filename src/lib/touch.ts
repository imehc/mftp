/**
 * 触控目标密度（纯 rem 刻度，随根级 `--ui-scale` 显示大小等比缩放）。
 *
 * 默认 100% 比例下：常规 2.75rem（44px）、紧凑工具栏 2.5rem（40px）；
 * 用户调整显示大小（如 75% / 125%）时所有组件平滑跟随缩放，不强行卡死 px 下限。
 */
export const TOUCH_TARGET_CLASS =
  "max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11";

/**
 * 紧凑工具栏触控密度（2.5rem 实体表面），用于标题栏和次要工具栏，
 * 在 3.25rem 顶栏中居中且留有呼吸边距，同时避免 360px 窄屏单行溢出。
 */
export const TOUCH_TARGET_COMPACT_CLASS =
  "max-md:min-h-10 max-md:min-w-10 pointer-coarse:min-h-10 pointer-coarse:min-w-10";

/**
 * 让共享容器（如 ToolPageHeader）内裸传入的按钮与链接在移动端至少达到 2.5rem 实体热区，
 * 已使用 Button 自身尺寸分级的控件则继续遵循各自实体刻度。
 */
export const TOUCH_TARGET_CHILDREN_CLASS =
  "[&_a:not([data-ui-control=button])]:max-md:min-h-10 [&_a:not([data-ui-control=button])]:max-md:min-w-10 [&_a:not([data-ui-control=button])]:pointer-coarse:min-h-10 [&_a:not([data-ui-control=button])]:pointer-coarse:min-w-10 [&_button:not([data-ui-control=button])]:max-md:min-h-10 [&_button:not([data-ui-control=button])]:max-md:min-w-10 [&_button:not([data-ui-control=button])]:pointer-coarse:min-h-10 [&_button:not([data-ui-control=button])]:pointer-coarse:min-w-10";
