import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

export default function ImagePreview({
  url,
  name,
  onReady,
  onError,
  bottomInset,
}: {
  url: string;
  name: string;
  onReady: () => void;
  onError: () => void;
  bottomInset: boolean;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const pinchRef = useRef<{
    distance: number;
    startZoom: number;
    ratioX: number;
    ratioY: number;
    midX: number;
    midY: number;
  } | null>(null);
  const pendingAnchorRef = useRef<{
    ratioX: number;
    ratioY: number;
    midX: number;
    midY: number;
  } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(
    null,
  );
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(
    null,
  );
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // 图片按真实可用像素适配；内容倍率独立于界面 rem 缩放，不改变控件大小。
  const fit =
    natural.width && natural.height
      ? Math.min(size.width / natural.width, size.height / natural.height)
      : 0;
  const width = natural.width * fit * zoom,
    height = natural.height * fit * zoom;

  function resize(next: number) {
    const clamped = Math.round(Math.min(4, Math.max(0.5, next)) * 100) / 100;
    setZoom(clamped);
    if (clamped === 1) viewport.current?.scrollTo({ left: 0, top: 0 });
  }

  function touchDistance(touches: TouchList | React.TouchList) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  }

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;

    // 使用非 passive 监听阻止双指捏合与浏览器默认缩放/滚动冲突。
    const onNativeTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !pinchRef.current || !natural.width) {
        return;
      }
      event.preventDefault();
      const dist = touchDistance(event.touches);
      if (pinchRef.current.distance <= 0) return;
      const rect = element.getBoundingClientRect();
      const midX =
        (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left;
      const midY =
        (event.touches[0].clientY + event.touches[1].clientY) / 2 - rect.top;
      pendingAnchorRef.current = {
        ratioX: pinchRef.current.ratioX,
        ratioY: pinchRef.current.ratioY,
        midX,
        midY,
      };
      resize(pinchRef.current.startZoom * (dist / pinchRef.current.distance));
    };

    element.addEventListener("touchmove", onNativeTouchMove, {
      passive: false,
    });
    return () => element.removeEventListener("touchmove", onNativeTouchMove);
  }, [natural.width]);

  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    const element = viewport.current;
    if (!anchor || !element || !width || !height) return;
    pendingAnchorRef.current = null;
    element.scrollLeft = Math.max(0, width * anchor.ratioX - anchor.midX);
    element.scrollTop = Math.max(0, height * anchor.ratioY - anchor.midY);
  }, [width, height]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      <div
        ref={viewport}
        className="bg-muted/40 min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg"
        tabIndex={0}
        aria-label={t`图片预览区域`}
        onTouchStart={(event) => {
          if (event.touches.length === 2 && viewport.current && natural.width) {
            touchStartRef.current = null;
            lastTapRef.current = null;
            const rect = viewport.current.getBoundingClientRect();
            const midX =
              (event.touches[0].clientX + event.touches[1].clientX) / 2 -
              rect.left;
            const midY =
              (event.touches[0].clientY + event.touches[1].clientY) / 2 -
              rect.top;
            pinchRef.current = {
              distance: touchDistance(event.touches),
              startZoom: zoom,
              ratioX:
                width > 0 ? (viewport.current.scrollLeft + midX) / width : 0.5,
              ratioY:
                height > 0 ? (viewport.current.scrollTop + midY) / height : 0.5,
              midX,
              midY,
            };
            return;
          }
          if (event.touches.length === 1 && natural.width) {
            const touch = event.touches[0];
            touchStartRef.current = {
              x: touch.clientX,
              y: touch.clientY,
              moved: false,
            };
          }
        }}
        onTouchMove={(event) => {
          if (event.touches.length === 1 && touchStartRef.current) {
            const touch = event.touches[0];
            if (
              Math.hypot(
                touch.clientX - touchStartRef.current.x,
                touch.clientY - touchStartRef.current.y,
              ) > 10
            ) {
              touchStartRef.current.moved = true;
            }
          }
        }}
        onTouchEnd={(event) => {
          if (event.touches.length < 2) pinchRef.current = null;
          if (
            event.touches.length === 0 &&
            touchStartRef.current &&
            !touchStartRef.current.moved &&
            natural.width
          ) {
            const { x, y } = touchStartRef.current;
            const now = performance.now();
            const previous = lastTapRef.current;
            if (
              previous &&
              now - previous.time < 280 &&
              Math.hypot(x - previous.x, y - previous.y) < 28
            ) {
              lastTapRef.current = null;
              resize(zoom > 1.15 ? 1 : 2);
            } else {
              lastTapRef.current = { time: now, x, y };
            }
          }
          if (event.touches.length === 0) touchStartRef.current = null;
        }}
        onTouchCancel={() => {
          pinchRef.current = null;
          touchStartRef.current = null;
        }}
      >
        <div
          className="grid min-h-full min-w-full place-items-center"
          style={{ width: width || "100%", height: height || "100%" }}
        >
          <img
            src={url}
            alt={name}
            draggable={false}
            className="block max-w-none"
            style={{
              width: width || undefined,
              height: height || undefined,
              visibility: natural.width ? "visible" : "hidden",
            }}
            onLoad={(e) => {
              setNatural({
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              });
              onReady();
            }}
            onError={onError}
          />
        </div>
      </div>
      <div
        className={cn(
          "border-border/80 flex shrink-0 items-center justify-around gap-1.5 border-t pt-2 md:justify-end",
          bottomInset && "pb-[max(0.75rem,var(--safe-bottom,0px))]",
        )}
      >
        <Button
          variant="ghost"
          size={desktop ? "sm" : "icon-sm"}
          aria-label={
            desktop ? undefined : t({ message: "缩小", context: "zoom" })
          }
          title={desktop ? undefined : t({ message: "缩小", context: "zoom" })}
          className="min-w-0"
          disabled={!natural.width || zoom <= 0.5}
          onClick={() => resize(zoom - 0.25)}
        >
          <ZoomOut
            data-icon={desktop ? "inline-start" : undefined}
            aria-hidden
          />
          {desktop ? (
            <span className="truncate">
              <Trans context="zoom">缩小</Trans>
            </span>
          ) : null}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="min-w-0 tabular-nums max-md:px-2"
          disabled={!natural.width}
          onClick={() => resize(1)}
        >
          {desktop ? <Maximize data-icon="inline-start" aria-hidden /> : null}
          <span className="truncate">
            {zoom === 1 ? (
              <Trans>适应窗口</Trans>
            ) : (
              `${Math.round(zoom * 100)}%`
            )}
          </span>
        </Button>
        <Button
          variant="ghost"
          size={desktop ? "sm" : "icon-sm"}
          aria-label={
            desktop ? undefined : t({ message: "放大", context: "zoom" })
          }
          title={desktop ? undefined : t({ message: "放大", context: "zoom" })}
          className="min-w-0"
          disabled={!natural.width || zoom >= 4}
          onClick={() => resize(zoom + 0.25)}
        >
          <ZoomIn
            data-icon={desktop ? "inline-start" : undefined}
            aria-hidden
          />
          {desktop ? (
            <span className="truncate">
              <Trans context="zoom">放大</Trans>
            </span>
          ) : null}
        </Button>
      </div>
    </div>
  );
}
