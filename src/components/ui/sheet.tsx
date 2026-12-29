import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";
import * as React from "react";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { Button } from "~/components/ui/button";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

interface SheetContextValue {
  close: () => void;
}

const SheetContext = React.createContext<SheetContextValue>({
  close: () => {},
});

function Sheet({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root>) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolledOpen;

  function handleOpenChange(nextOpen: boolean) {
    if (openProp === undefined) {
      setUncontrolledOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  }

  return (
    <SheetContext.Provider value={{ close: () => handleOpenChange(false) }}>
      <SheetPrimitive.Root
        data-slot="sheet"
        open={open}
        onOpenChange={handleOpenChange}
        {...props}
      />
    </SheetContext.Provider>
  );
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "motion-safe:data-open:animate-in data-open:fade-in-0 motion-safe:data-closed:animate-out data-closed:fade-out-0 fixed inset-0 isolate z-50 bg-(--scrim) data-closed:duration-150 data-closed:ease-(--ease-ui-out) data-open:duration-200 data-open:ease-(--ease-ui-out) supports-backdrop-filter:backdrop-blur-xs motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

const SWIPE_CLOSE_DISTANCE = 72;
const SWIPE_CLOSE_VELOCITY = 0.45;

function SheetContent({
  className,
  style,
  children,
  side = "left",
  mobileSide,
  showCloseButton = true,
  showGrabber,
  adaptiveDensity = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left";
  /** 移动端方向覆写；默认将桌面右侧抽屉转为原生感底部抽屉，左侧导航抽屉保持不变。 */
  mobileSide?: "top" | "right" | "bottom" | "left";
  showCloseButton?: boolean;
  /** 底部抽屉顶部拖拽抓手，默认仅在移动端底部抽屉显示。 */
  showGrabber?: boolean;
  adaptiveDensity?: boolean;
}) {
  const desktop = useDesktopLayout();
  const { close } = React.useContext(SheetContext);
  const effectiveSide = !desktop
    ? (mobileSide ?? (side === "right" ? "bottom" : side))
    : side;
  const isMobileBottom = !desktop && effectiveSide === "bottom";
  const renderGrabber = showGrabber ?? isMobileBottom;

  const dragStartRef = React.useRef<{ y: number; time: number } | null>(null);
  const [dragY, setDragY] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);

  function handleGrabberPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!isMobileBottom) return;
    dragStartRef.current = { y: event.clientY, time: performance.now() };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleGrabberPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const delta = Math.max(0, event.clientY - dragStartRef.current.y);
    setDragY(delta);
  }

  function finishGrabberDrag(event: React.PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    if (!start) return;
    dragStartRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const delta = Math.max(0, event.clientY - start.y);
    const elapsed = Math.max(1, performance.now() - start.time);
    const velocity = delta / elapsed;
    setDragging(false);
    setDragY(0);
    if (
      delta >= SWIPE_CLOSE_DISTANCE ||
      (delta >= 24 && velocity >= SWIPE_CLOSE_VELOCITY)
    ) {
      close();
    }
  }

  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        data-material-surface=""
        data-side={effectiveSide}
        style={{
          ...style,
          ...(dragY > 0
            ? {
                transform: `translateY(${dragY}px)`,
                transition: dragging ? "none" : undefined,
              }
            : undefined),
        }}
        className={cn(
          // Portal 挂在 body 下，拿不到 .app-shell 的安全区 padding，按贴边方向精确留白。
          "bg-popover text-popover-foreground ring-foreground/10 motion-safe:data-open:animate-in motion-safe:data-closed:animate-out fixed z-50 flex flex-col gap-4 overflow-y-auto overscroll-contain text-sm shadow-lg ring-1 transition outline-none data-closed:duration-200 data-closed:ease-(--ease-ui-drawer) data-open:duration-280 data-open:ease-(--ease-ui-drawer) motion-reduce:animate-none",
          adaptiveDensity && "ui-density-adaptive",
          effectiveSide === "left" &&
            "data-open:slide-in-from-left data-closed:slide-out-to-left inset-y-0 left-0 h-full w-3/4 max-w-sm border-r",
          effectiveSide === "right" &&
            "data-open:slide-in-from-right data-closed:slide-out-to-right inset-y-0 right-0 h-full w-3/4 max-w-sm border-l",
          effectiveSide === "top" &&
            "data-open:slide-in-from-top data-closed:slide-out-to-top inset-x-0 top-0 h-auto border-b",
          effectiveSide === "bottom" &&
            "data-open:slide-in-from-bottom data-closed:slide-out-to-bottom inset-x-0 bottom-0 h-auto max-h-[90dvh] w-full max-w-none rounded-t-2xl border-t",
          className,
          // 放在 className 之后确保调用方写 p-0 / py-0 时不会抹掉移动端安全区留白，且底部抽屉不吃顶部刘海。
          effectiveSide !== "bottom" && "pt-(--safe-top,0px)",
          effectiveSide !== "top" && "pb-(--safe-bottom,0px)",
          "pr-(--safe-right,0px) pl-(--safe-left,0px)",
        )}
        {...props}
      >
        <MaterialLayer interactive={false} />
        {renderGrabber ? (
          <div
            data-slot="sheet-grabber"
            aria-hidden="true"
            onPointerDown={handleGrabberPointerDown}
            onPointerMove={handleGrabberPointerMove}
            onPointerUp={finishGrabberDrag}
            onPointerCancel={finishGrabberDrag}
            className="flex shrink-0 touch-none items-center justify-center pt-2.5 pb-1 select-none"
          >
            <span className="bg-muted-foreground/25 h-1 w-9 rounded-full" />
          </div>
        ) : null}
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close data-slot="sheet-close" asChild>
            <Button
              variant="ghost"
              className={cn(
                "absolute right-[calc(0.75rem+var(--safe-right,0px))]",
                effectiveSide === "bottom"
                  ? renderGrabber
                    ? "top-5"
                    : "top-2.5"
                  : "top-[calc(0.625rem+var(--safe-top,0px))]",
              )}
              size="icon-sm"
            >
              <XIcon />
              <span className="sr-only">
                <Trans>关闭</Trans>
              </span>
            </Button>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
}

function SheetHeader({
  className,
  children,
  actions,
  showCloseButton = false,
  ...props
}: React.ComponentProps<"div"> & {
  /** 同排右侧辅助操作（如刷新、清空）；与标题和关闭键天然水平垂直居中对齐。 */
  actions?: React.ReactNode;
  /** 在标题栏内同行渲染关闭按钮；使用时应在 SheetContent 上关闭默认绝对定位关闭键。 */
  showCloseButton?: boolean;
}) {
  if (showCloseButton || actions) {
    return (
      <div
        data-slot="sheet-header"
        className={cn(
          "flex shrink-0 items-center justify-between gap-2 px-4 py-3",
          className,
        )}
        {...props}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {showCloseButton ? (
            <SheetPrimitive.Close data-slot="sheet-close" asChild>
              <Button variant="ghost" size="icon-sm" className="-mr-1 shrink-0">
                <XIcon />
                <span className="sr-only">
                  <Trans>关闭</Trans>
                </span>
              </Button>
            </SheetPrimitive.Close>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4", className)}
      {...props}
    >
      {children}
    </div>
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  );
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className,
      )}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetOverlay,
  SheetPortal,
  SheetTitle,
  SheetTrigger,
};
