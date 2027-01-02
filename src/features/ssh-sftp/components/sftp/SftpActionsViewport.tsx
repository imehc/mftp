import {
  createContext,
  type ReactNode,
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from "react";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";

import { useSftpWindowInset } from "./use-sftp-window-inset";

interface ActionsViewport {
  scroller: HTMLDivElement;
  margin: string;
}

const SftpActionsContext = createContext<ActionsViewport | null>(null);

/** 文件行正文继续经过固定表头，操作玻璃只在可操作的正文区域挂载。 */
export function SftpActionsViewport({
  children,
  scroller,
  topInset,
}: {
  children: ReactNode;
  scroller: HTMLDivElement | null;
  topInset: number;
}) {
  const liquid = useLiquidMaterialEffects();
  const { windowInset, bottomInset } = useSftpWindowInset(scroller, liquid);
  const top = Math.ceil(topInset + windowInset);
  const margin = `-${top}px 0px -${Math.ceil(bottomInset)}px 0px`;
  return (
    <SftpActionsContext
      value={liquid && scroller ? { scroller, margin } : null}
    >
      {children}
    </SftpActionsContext>
  );
}

/** 透明遮罩不会阻止引擎邻近融合，离开正文的行操作须实际释放画布。 */
export function useSftpActionsVisibility(onHidden: () => void) {
  const hide = useEffectEvent(onHidden);
  const viewport = useContext(SftpActionsContext);
  const scroller = viewport?.scroller;
  const margin = viewport?.margin;
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [observed, setObserved] = useState<
    (ActionsViewport & { target: Element }) | null
  >(null);

  useLayoutEffect(() => {
    if (!scroller || !margin || !element) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!active || !entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 1) {
          setObserved({ scroller, margin, target: entry.target });
        } else {
          setObserved(null);
          hide();
        }
      },
      { root: scroller, rootMargin: margin, threshold: 1 },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [scroller, margin, element]);

  return {
    ref: viewport ? setElement : undefined,
    visible:
      !viewport ||
      (observed?.scroller === viewport.scroller &&
        observed.margin === viewport.margin &&
        observed.target === element),
  };
}
