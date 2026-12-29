import { Component, lazy, type ReactNode, Suspense } from "react";

import { useSettingsStore } from "~/store/settings";

const LiquidSurface = lazy(() => import("./LiquidSurface"));

/** 模块加载或初始化失败只影响本层。外部控件、焦点和已保存的选择保持不变。 */
class SurfaceBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** 作为现有控件的绝对定位装饰层。取样范围只包含自己的色带，不接收业务内容。 */
export function MaterialLayer() {
  const material = useSettingsStore((state) => state.material);
  if (material === "standard") return null;

  return (
    <span aria-hidden="true" data-material-backdrop="">
      <span data-material-band="" />
      <span
        data-material-face=""
        data-glass-host={material === "liquid" ? "" : undefined}
      >
        {material === "liquid" ? (
          <SurfaceBoundary>
            <Suspense fallback={null}>
              <LiquidSurface />
            </Suspense>
          </SurfaceBoundary>
        ) : null}
      </span>
    </span>
  );
}
