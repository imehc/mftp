import { Trans } from "@lingui/react/macro";
import { RefreshCw, TriangleAlert } from "lucide-react";

import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";

import { Application } from "./pixi-application";

/**
 * 为静态棋盘封装按需渲染器：
 * 配合 `autoStart: false` 避免静止棋盘持续 60fps 空转耗电；
 * 在状态更新、指针悬停、窗口缩放与 GSAP 补间期间合并为单帧重绘，切回前台时补画一帧。
 */
export function createOnDemandRenderer(app: Application) {
  let frame: number | null = null;
  let disposed = false;

  const render = () => {
    frame = null;
    if (!disposed && !document.hidden) app.render();
  };

  const invalidate = () => {
    if (frame === null && !disposed && !document.hidden) {
      frame = requestAnimationFrame(render);
    }
  };

  const onVisible = () => {
    if (!document.hidden) invalidate();
  };

  document.addEventListener("visibilitychange", onVisible);

  return {
    invalidate,
    dispose() {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }
    },
  };
}

/** 统一挂载按需渲染 Pixi 棋盘，处理初始化失败、容器缩放与 WebGL 上下文丢失。 */
export function mountOnDemandPixiApp<S extends { destroy(): void }>(
  host: HTMLElement,
  options: {
    onCreate(app: Application, invalidate: () => void): S;
    onReady(scene: S): void;
    onError(): void;
  },
): () => void {
  let disposed = false;
  let app: Application | null = null;
  let scene: S | null = null;
  let renderer: ReturnType<typeof createOnDemandRenderer> | null = null;
  let observer: ResizeObserver | null = null;

  let removeContextListener = () => {};

  const teardown = () => {
    observer?.disconnect();
    observer = null;
    removeContextListener();
    removeContextListener = () => {};
    renderer?.dispose();
    renderer = null;
    scene?.destroy();
    scene = null;
    app?.destroy(true, { children: true });
    app = null;
  };

  void (async () => {
    const nextApp = new Application();
    try {
      await nextApp.init({
        antialias: true,
        backgroundAlpha: 0,
        resolution: Math.min(window.devicePixelRatio || 1, 3),
        autoDensity: true,
        autoStart: false,
        resizeTo: host,
      });
    } catch {
      if (!disposed) options.onError();
      return;
    }
    if (disposed) {
      nextApp.destroy(true);
      return;
    }
    app = nextApp;
    const canvas = nextApp.canvas;

    const onContextLost = (event: Event) => {
      event.preventDefault();
      if (disposed) return;
      teardown();
      options.onError();
    };

    canvas.addEventListener("webglcontextlost", onContextLost);
    removeContextListener = () =>
      canvas.removeEventListener("webglcontextlost", onContextLost);

    try {
      host.appendChild(canvas);
      renderer = createOnDemandRenderer(nextApp);
      scene = options.onCreate(nextApp, renderer.invalidate);
      observer = new ResizeObserver(() => {
        if (disposed || !app || !renderer) return;
        app.resize();
        renderer.invalidate();
      });
      observer.observe(host);
      nextApp.resize();
      options.onReady(scene);
      renderer.invalidate();
    } catch {
      if (!disposed) {
        teardown();
        options.onError();
      }
    }
  })();

  return () => {
    disposed = true;
    teardown();
  };
}

/** Pixi 棋盘初始化或 WebGL 上下文丢失时的就地恢复兜底。 */
export function PixiStageError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex h-full w-full items-center justify-center p-4">
      <StateView
        kind="error"
        icon={<TriangleAlert className="size-4" />}
        title={<Trans>棋盘渲染不可用</Trans>}
        description={<Trans>图形上下文初始化失败或已重置，请重试。</Trans>}
        action={
          <Button variant="soft" size="sm" onClick={onRetry}>
            <RefreshCw data-icon="inline-start" />
            <Trans>重试</Trans>
          </Button>
        }
      />
    </div>
  );
}
