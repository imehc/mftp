import type { ReactNode } from "react";

import { useLiquidPageScope } from "./LiquidPageScope";
import { MaterialPaintBoundary } from "./MaterialPaintBoundary";

/** Portal 保留页面归属，独立等待面板及可见控件的实际首帧。 */
export function MaterialPortalBoundary({ children }: { children: ReactNode }) {
  const page = useLiquidPageScope();
  return (
    <MaterialPaintBoundary
      enabled={page}
      generation="portal"
      regionSelector="[data-material-portal-region]"
      shellSelector="[data-material-portal-region]"
      focusOnRelease
    >
      {children}
    </MaterialPaintBoundary>
  );
}
