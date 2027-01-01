import "./material-paint.css";

import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  isMaterialPaintDisplayed,
  isMaterialPaintReady,
  isMaterialPaintVisible,
  materialPaintControl,
  materialPaintHost,
} from "~/components/liquid-glass/first-paint";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialPaintFallbackContext } from "~/components/liquid-glass/paint-fallback";
import {
  preloadLiquidMaterial,
  warmLiquidMaterial,
} from "~/components/liquid-glass/preload";

type PaintStatus = "pending" | "ready" | "fallback";

const MaterialPaintStatusContext = createContext<PaintStatus | null>(null);

export function useMaterialPaintStatus() {
  return useContext(MaterialPaintStatusContext);
}

// 这是准备失败的上界，超出后卸载装饰并保持静态，不冒充绘制就绪。
const PREPARATION_LIMIT = 4000;

/** 首帧协调只管理显隐与绘制代次，业务树和交互状态仍由原组件持有。 */
export function MaterialPaintBoundary({
  generation,
  children,
  regionSelector,
  shellSelector,
  enabled = true,
  focusOnRelease = false,
}: {
  generation: string;
  children: ReactNode;
  regionSelector: string;
  shellSelector: string;
  enabled?: boolean;
  focusOnRelease?: boolean;
}) {
  const inheritedFallback = useContext(MaterialPaintFallbackContext);
  const effects = useLiquidMaterialEffects();
  const liquid = enabled && effects;
  const root = useRef<HTMLDivElement>(null);
  const [paint, setPaint] = useState({
    generation,
    liquid,
    status: "pending" as PaintStatus,
  });
  if (paint.generation !== generation || paint.liquid !== liquid) {
    setPaint({ generation, liquid, status: "pending" });
  }
  const status =
    paint.generation === generation && paint.liquid === liquid
      ? paint.status
      : "pending";

  useLayoutEffect(() => {
    const scope = root.current;
    if (!scope || !liquid) return;
    let active = true;
    let completed = false;
    let outcome: PaintStatus = "pending";
    let modules = false;
    let frame = 0;
    const waiting = new Map<HTMLElement, { inert: boolean; timer?: number }>();
    const focused = document.activeElement;
    const regions = Array.from(
      scope.querySelectorAll<HTMLElement>(regionSelector),
    ).filter((node) => !node.inert);
    for (const region of regions) region.inert = true;

    const release = () => {
      for (const region of regions) region.inert = false;
      if (
        focused instanceof HTMLElement &&
        focused.isConnected &&
        regions.some((region) => region.contains(focused)) &&
        document.activeElement === document.body
      ) {
        focused.focus({ preventScroll: true });
      } else if (focusOnRelease && !scope.contains(document.activeElement)) {
        // Portal 准备时保持焦点陷阱；解除 inert 后恢复首个可用入口。
        const region = regions.find((node) => node.isConnected);
        const target = region?.querySelector<HTMLElement>(
          'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [href], [tabindex="0"]',
        );
        (target ?? region)?.focus({ preventScroll: true });
      }
    };

    const releaseControl = (host: HTMLElement) => {
      const pending = waiting.get(host);
      if (!pending) return;
      clearTimeout(pending.timer);
      host.inert = pending.inert;
      host.removeAttribute("data-material-paint-pending");
      waiting.delete(host);
    };

    const finish = (next: PaintStatus) => {
      if (
        !active ||
        (completed && (outcome !== "ready" || next !== "fallback"))
      )
        return;
      completed = true;
      outcome = next;
      if (next === "fallback") {
        observer.disconnect();
        resize.disconnect();
        for (const host of waiting.keys()) releaseControl(host);
      } else {
        syncControls();
      }
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      release();
      setPaint({ generation, liquid, status: next });
    };

    const syncControls = () => {
      if (!active || outcome !== "ready") return;
      const pendingHosts = new Set<HTMLElement>();
      for (const marker of scope.querySelectorAll<HTMLElement>(
        "[data-material-paint]",
      )) {
        if (
          isMaterialPaintDisplayed(materialPaintHost(marker)) &&
          !isMaterialPaintReady(marker)
        )
          pendingHosts.add(materialPaintControl(marker));
      }
      for (const host of waiting.keys()) {
        if (!pendingHosts.has(host) || !host.isConnected) releaseControl(host);
      }
      for (const host of pendingHosts) {
        let pending = waiting.get(host);
        if (!pending) {
          pending = { inert: host.inert };
          waiting.set(host, pending);
          host.setAttribute("data-material-paint-pending", "");
          host.inert = true;
        }
        if (!pending.timer && isMaterialPaintVisible(host)) {
          pending.timer = window.setTimeout(() => {
            if (host.isConnected && isMaterialPaintVisible(host))
              finish("fallback");
            else if (pending) pending.timer = undefined;
          }, PREPARATION_LIMIT);
        }
      }
    };

    const inspect = () => {
      frame = 0;
      if (!modules || !active || completed) return;
      const markers = scope.querySelectorAll<HTMLElement>(
        "[data-material-paint]",
      );
      for (const marker of markers) {
        if (
          isMaterialPaintVisible(materialPaintHost(marker)) &&
          !isMaterialPaintReady(marker)
        )
          return;
      }
      finish("ready");
    };

    const schedule = () => {
      if (!frame && !completed) frame = requestAnimationFrame(inspect);
    };

    const observer = new MutationObserver((records) => {
      if (!active) return;
      if (!completed) return schedule();
      // 上游在上下文丢失时撤销就绪标记；已展示正文直接转为稳定静态。
      if (
        records.some((record) => {
          const node = record.target;
          return (
            node instanceof HTMLElement &&
            node.isConnected &&
            record.type === "attributes" &&
            (record.attributeName === "data-glass-ready" ||
              record.attributeName === "data-ready") &&
            !node.hasAttribute(record.attributeName) &&
            Array.from(
              scope.querySelectorAll<HTMLElement>("[data-material-paint]"),
            ).some(
              (marker) =>
                isMaterialPaintDisplayed(materialPaintHost(marker)) &&
                (materialPaintHost(marker) === node ||
                  materialPaintHost(marker).contains(node)),
            )
          );
        })
      )
        return finish("fallback");
      syncControls();
    });
    observer.observe(scope, {
      attributes: true,
      attributeFilter: [
        "data-glass-ready",
        "data-ready",
        "data-material-paint",
        "class",
        "style",
        "hidden",
      ],
      childList: true,
      subtree: true,
    });
    const resize = new ResizeObserver(() =>
      completed ? syncControls() : schedule(),
    );
    const shell = scope.querySelector(shellSelector);
    if (shell) resize.observe(shell);
    scope.addEventListener("scroll", syncControls, true);
    const limit = window.setTimeout(
      () => finish("fallback"),
      PREPARATION_LIMIT,
    );
    void preloadLiquidMaterial().then(
      (available) => {
        if (!active) return;
        if (!available) finish("fallback");
        else {
          modules = true;
          schedule();
        }
      },
      () => finish("fallback"),
    );
    return () => {
      active = false;
      observer.disconnect();
      resize.disconnect();
      scope.removeEventListener("scroll", syncControls, true);
      for (const host of waiting.keys()) releaseControl(host);
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      release();
    };
  }, [generation, liquid, regionSelector, shellSelector, focusOnRelease]);

  function preload() {
    if (liquid) warmLiquidMaterial();
  }

  return (
    <MaterialPaintStatusContext value={liquid ? status : null}>
      <MaterialPaintFallbackContext
        value={inheritedFallback || (liquid && status === "fallback")}
      >
        <div
          ref={root}
          className="contents"
          data-material-paint-generation={generation}
          data-material-first-paint={liquid ? status : undefined}
          onPointerEnter={preload}
          onFocusCapture={preload}
          onPointerDownCapture={preload}
          onClickCapture={preload}
        >
          {children}
        </div>
      </MaterialPaintFallbackContext>
    </MaterialPaintStatusContext>
  );
}
