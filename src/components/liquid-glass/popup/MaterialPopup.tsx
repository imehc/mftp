import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { useSettingsStore } from "~/store/settings";

import { MaterialDialogSurface } from "../dialog/MaterialDialogSurface";
import { useLiquidMaterialEffects } from "../MaterialEffects";
import { loadLiquidPopup } from "../preload";
import { MaterialLayer } from "../surface/MaterialLayer";
import { SurfaceBoundary } from "../SurfaceBoundary";

const LiquidPopup = lazy(loadLiquidPopup);
const PopupContext = createContext<{
  anchor: HTMLElement | null;
  setAnchor: (element: HTMLElement | null) => void;
  setPanel: (element: HTMLElement | null) => void;
} | null>(null);
const TriggerContext = createContext(false);

function PopupFallback({ panel }: { panel: HTMLElement | null }) {
  useLayoutEffect(() => {
    if (!panel) return;
    const original = panel.getAttribute("data-glass-off");
    panel.setAttribute("data-glass-off", "");
    return () => {
      if (original === null) panel.removeAttribute("data-glass-off");
      else panel.setAttribute("data-glass-off", original);
    };
  }, [panel]);
  return null;
}

/** 原 Radix 树常驻；懒加载只增加装饰，不重挂触发器、输入或内容。 */
export function MaterialPopupProvider({
  children,
  opening = "grow",
}: {
  children: ReactNode;
  opening?: "grow" | "stretch";
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const liquid = useLiquidMaterialEffects();
  return (
    <PopupContext value={{ anchor, setAnchor, setPanel }}>
      {children}
      {liquid && anchor ? (
        <SurfaceBoundary fallback={<PopupFallback panel={panel} />}>
          <Suspense fallback={null}>
            <LiquidPopup anchor={anchor} panel={panel} opening={opening} />
          </Suspense>
        </SurfaceBoundary>
      ) : null}
    </PopupContext>
  );
}

export function MaterialPopupTriggerScope({
  children,
}: {
  children: ReactNode;
}) {
  return <TriggerContext value={true}>{children}</TriggerContext>;
}

export function useMaterialPopupTrigger() {
  return useContext(TriggerContext);
}

/** 隐藏标记以父节点注册真实宿主，不占布局、不接管 ref 或事件。 */
export function MaterialPopupAnchor() {
  const material = useSettingsStore((state) => state.material);
  const liquid = useLiquidMaterialEffects();
  const context = useContext(PopupContext);
  const register = context?.setAnchor;
  const marker = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!register) return;
    register(marker.current?.parentElement ?? null);
    return () => register(null);
  }, [register, material]);
  if (material === "standard") return null;
  return (
    <>
      <span
        ref={marker}
        hidden
        aria-hidden="true"
        data-material-paint={liquid && register ? "popup" : undefined}
      />
      <MaterialLayer staticOnly />
    </>
  );
}

export function MaterialPopupSurface() {
  const material = useSettingsStore((state) => state.material);
  const context = useContext(PopupContext);
  const register = context?.setPanel;
  const marker = useRef<HTMLSpanElement>(null);
  const liquid = useLiquidMaterialEffects();
  const scoped = useLiquidPageActive();
  useLayoutEffect(() => {
    const panel = marker.current?.parentElement;
    const anchor = context?.anchor;
    if (!scoped || !panel || !anchor) return;
    const property = "--material-popup-anchor-width";
    const original = panel.style.getPropertyValue(property);
    // 布局宽度不含玻璃入场缩放，避免 Radix 将动画后的宽度反复写回菜单。
    const measure = () =>
      panel.style.setProperty(property, getComputedStyle(anchor).width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(anchor);
    return () => {
      observer.disconnect();
      if (original) panel.style.setProperty(property, original);
      else panel.style.removeProperty(property);
    };
  }, [scoped, context?.anchor, material]);
  useLayoutEffect(() => {
    if (!register) return;
    register(marker.current?.parentElement ?? null);
    return () => register(null);
  }, [register, material]);
  useLayoutEffect(() => {
    const panel = marker.current?.parentElement;
    if (!panel || !liquid || !context?.anchor) return;
    panel.setAttribute("data-material-popup-pending", "");
    return () => panel.removeAttribute("data-material-popup-pending");
  }, [liquid, context?.anchor]);
  if (material === "standard") return null;
  return (
    <>
      <span ref={marker} hidden aria-hidden="true" />
      {liquid ? (
        context?.anchor ? null : (
          <MaterialDialogSurface />
        )
      ) : (
        <MaterialLayer interactive={false} staticOnly={!!context?.anchor} />
      )}
    </>
  );
}
