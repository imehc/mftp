/** 预热和 React.lazy 复用同一个请求，不挂载业务页面。 */
function cached<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return () => (pending ??= load());
}

export const loadLiquidSurface = cached(
  () => import("./surface/LiquidSurface"),
);
export const loadLiquidControl = cached(
  () => import("./surface/LiquidControlSurface"),
);
export const loadLiquidActions = cached(
  () => import("./surface/LiquidActionGroupSurface"),
);
export const loadLiquidPopup = cached(() => import("./popup/LiquidPopup"));
export const loadLiquidLens = cached(() => import("./lens/LiquidLens"));
export const loadLiquidSwitch = cached(() => import("./switch/LiquidSwitch"));

/** 只在主窗口液态导航意图或首帧准备时调用。 */
export const preloadLiquidMaterial = cached(async () => {
  await Promise.all([
    loadLiquidSurface(),
    loadLiquidControl(),
    loadLiquidActions(),
    loadLiquidPopup(),
    loadLiquidLens(),
    loadLiquidSwitch(),
    import("@mftp/liquid-glass/controls/glass/runtime").then((module) =>
      module.getGlassRuntime(),
    ),
  ]);
  // 固定包未导出场景引擎，不绕过包边界；程序仍由上游原语准备。
  return true;
});

export function warmLiquidMaterial() {
  void preloadLiquidMaterial().catch(() => {
    // 入口预热失败由页面首帧边界统一降级，不产生未处理拒绝。
  });
}
