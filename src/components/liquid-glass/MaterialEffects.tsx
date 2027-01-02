import { createContext, type ReactNode, useContext } from "react";

import { useSettingsStore } from "~/store/settings";

import { MaterialPaintFallbackContext } from "./paint-fallback";

const MaterialEffectsContext = createContext(true);

/** 辅助 WebView 沿用外观配色，只绘制静态材质，不加载主窗口光学运行时。 */
export function StaticMaterialProvider({ children }: { children: ReactNode }) {
  return (
    <MaterialEffectsContext value={false}>{children}</MaterialEffectsContext>
  );
}

export function useMaterialEffectsEnabled() {
  const enabled = useContext(MaterialEffectsContext);
  const fallback = useContext(MaterialPaintFallbackContext);
  return enabled && !fallback;
}

export function useLiquidMaterialEffects() {
  const enabled = useMaterialEffectsEnabled();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return enabled && liquid;
}
