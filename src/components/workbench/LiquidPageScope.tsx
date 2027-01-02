import {
  type ComponentType,
  createContext,
  type ReactNode,
  useContext,
} from "react";

import { isDesktopPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

const LiquidPageContext = createContext(false);

/** 只有已接入的页面声明归属；Portal 通过上下文延续范围，不继承主栏密度。 */
export function LiquidPageScope({ children }: { children: ReactNode }) {
  const desktop = isDesktopPlatform();
  return (
    <LiquidPageContext value={desktop}>
      {desktop ? (
        <div data-liquid-page="" className="contents">
          {children}
        </div>
      ) : (
        children
      )}
    </LiquidPageContext>
  );
}

export function useLiquidPageScope() {
  return useContext(LiquidPageContext);
}

export function useLiquidPageActive() {
  const scope = useLiquidPageScope();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  return scope && liquid;
}

/** 页面入口只包一次，不改变内部布局、表单节点和业务状态的挂载位置。 */
export function withLiquidPage<P extends object>(Page: ComponentType<P>) {
  return function LiquidPage(props: P) {
    return (
      <LiquidPageScope>
        <Page {...props} />
      </LiquidPageScope>
    );
  };
}
