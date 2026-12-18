import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";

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
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const pinchRef = useRef<{ distance: number; startZoom: number } | null>(null);
  const lastTapRef = useRef(0);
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

  function touchDistance(touches: React.TouchList) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      <div
        ref={viewport}
        className="bg-muted/40 min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg"
        tabIndex={0}
        aria-label={t`图片预览区域`}
        onTouchStart={(event) => {
          if (event.touches.length === 2) {
            pinchRef.current = {
              distance: touchDistance(event.touches),
              startZoom: zoom,
            };
            return;
          }
          if (event.touches.length === 1 && natural.width) {
            const now = performance.now();
            if (now - lastTapRef.current < 280) {
              lastTapRef.current = 0;
              resize(zoom > 1.15 ? 1 : 2);
            } else {
              lastTapRef.current = now;
            }
          }
        }}
        onTouchMove={(event) => {
          if (event.touches.length === 2 && pinchRef.current && natural.width) {
            const dist = touchDistance(event.touches);
            if (pinchRef.current.distance > 0) {
              resize(
                pinchRef.current.startZoom * (dist / pinchRef.current.distance),
              );
            }
          }
        }}
        onTouchEnd={(event) => {
          if (event.touches.length < 2) pinchRef.current = null;
        }}
        onTouchCancel={() => {
          pinchRef.current = null;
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
          "border-border/80 grid shrink-0 grid-cols-3 gap-1.5 border-t pt-2 md:flex md:items-center md:justify-end",
          bottomInset && "pb-[max(0.75rem,var(--safe-bottom,0px))]",
        )}
      >
        <Button
          variant="ghost"
          size="sm"
          className="min-w-0 max-md:px-2"
          disabled={!natural.width || zoom <= 0.5}
          onClick={() => resize(zoom - 0.25)}
        >
          <ZoomOut data-icon="inline-start" />
          <span className="truncate">
            <Trans context="zoom">缩小</Trans>
          </span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="min-w-0 tabular-nums max-md:px-2"
          disabled={!natural.width}
          onClick={() => resize(1)}
        >
          <Maximize data-icon="inline-start" className="hidden sm:inline" />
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
          size="sm"
          className="min-w-0 max-md:px-2"
          disabled={!natural.width || zoom >= 4}
          onClick={() => resize(zoom + 0.25)}
        >
          <ZoomIn data-icon="inline-start" />
          <span className="truncate">
            <Trans context="zoom">放大</Trans>
          </span>
        </Button>
      </div>
    </div>
  );
}
