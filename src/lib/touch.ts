/**
 * 触控目标密度。
 *
 * 粗指针（手机、平板）与窄窗口需要清晰的实体触控尺寸（常规 44px、紧凑工具栏 40px），
 * 且同时判断宽度与输入方式（宽屏平板为触摸输入，窄桌面窗口仍可能是鼠标）。
 *
 * 按钮通过自身 `density`（auto/adaptive/row）按尺寸分级呈现实体高度，不再使用
 * 透明 44px 占位套 24/28px 伪元素小表面的双轨方案，避免同行控件高度撕裂与间距失真。
 */
export const TOUCH_TARGET_CLASS =
  "max-md:min-h-[max(44px,2.75rem)] max-md:min-w-[max(44px,2.75rem)] pointer-coarse:min-h-[max(44px,2.75rem)] pointer-coarse:min-w-[max(44px,2.75rem)]";

/**
 * 紧凑工具栏触控密度（40px 实体表面），用于标题栏和次要工具栏，
 * 在 48–52px 顶栏中居中且留有呼吸边距，同时避免 360px 窄屏单行溢出。
 */
export const TOUCH_TARGET_COMPACT_CLASS =
  "max-md:min-h-[max(40px,2.5rem)] max-md:min-w-[max(40px,2.5rem)] pointer-coarse:min-h-[max(40px,2.5rem)] pointer-coarse:min-w-[max(40px,2.5rem)]";

/**
 * 让共享容器（如 ToolPageHeader）内裸传入的按钮与链接在移动端至少达到 40px 实体热区，
 * 已使用 Button 自身尺寸分级的控件则继续遵循各自实体刻度。
 */
export const TOUCH_TARGET_CHILDREN_CLASS =
  "[&_a:not([data-ui-control=button])]:max-md:min-h-[max(40px,2.5rem)] [&_a:not([data-ui-control=button])]:max-md:min-w-[max(40px,2.5rem)] [&_a:not([data-ui-control=button])]:pointer-coarse:min-h-[max(40px,2.5rem)] [&_a:not([data-ui-control=button])]:pointer-coarse:min-w-[max(40px,2.5rem)] [&_button:not([data-ui-control=button])]:max-md:min-h-[max(40px,2.5rem)] [&_button:not([data-ui-control=button])]:max-md:min-w-[max(40px,2.5rem)] [&_button:not([data-ui-control=button])]:pointer-coarse:min-h-[max(40px,2.5rem)] [&_button:not([data-ui-control=button])]:pointer-coarse:min-w-[max(40px,2.5rem)]";
