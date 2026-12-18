import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import { AnimatePresence, m, useIsPresent } from "motion/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";

import { Button } from "~/components/ui/button";
import {
  computeDialogOriginOffset,
  DIALOG_EXIT_TRANSITION,
  DIALOG_FOCUS_ENTER_TRANSITION,
  DIALOG_FOCUS_EXIT_TRANSITION,
  DIALOG_SPRING,
  DRAWER_ENTER_TRANSITION,
  DRAWER_EXIT_TRANSITION,
  OVERLAY_ENTER_TRANSITION,
  OVERLAY_EXIT_TRANSITION,
  type RectBox,
} from "~/lib/motion";
import {
  consumeRecentTriggerOrigin,
  recordTriggerElement,
} from "~/lib/trigger-origin";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

interface DialogMotionContextValue {
  open: boolean;
  triggerRect: RectBox | null;
  setTriggerRect: (rect: RectBox | null) => void;
}

const DialogMotionContext = React.createContext<DialogMotionContextValue>({
  open: false,
  triggerRect: null,
  setTriggerRect: () => {},
});

function Dialog({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const [triggerRect, setTriggerRect] = React.useState<RectBox | null>(null);
  const open = openProp ?? uncontrolledOpen;

  function handleOpenChange(nextOpen: boolean) {
    if (openProp === undefined) {
      setUncontrolledOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  }

  return (
    <DialogMotionContext.Provider value={{ open, triggerRect, setTriggerRect }}>
      <DialogPrimitive.Root
        data-slot="dialog"
        open={open}
        onOpenChange={handleOpenChange}
        {...props}
      />
    </DialogMotionContext.Provider>
  );
}

function DialogTrigger({
  onPointerDown,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  const { setTriggerRect } = React.useContext(DialogMotionContext);

  return (
    <DialogPrimitive.Trigger
      data-slot="dialog-trigger"
      onPointerDown={(event) => {
        const rect = recordTriggerElement(event.currentTarget);
        if (rect) setTriggerRect(rect);
        onPointerDown?.(event);
      }}
      {...props}
    />
  );
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  style,
  animate = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay> & {
  animate?: boolean;
}) {
  const isPresent = useIsPresent();

  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      asChild
      style={{
        ...(isPresent ? undefined : { pointerEvents: "none" }),
        ...style,
      }}
      {...props}
    >
      <m.div
        initial={animate ? { opacity: 0 } : false}
        animate={{ opacity: 1, transition: OVERLAY_ENTER_TRANSITION }}
        exit={
          animate
            ? { opacity: 0, transition: OVERLAY_EXIT_TRANSITION }
            : { opacity: 0, transition: { duration: 0 } }
        }
        className={cn("fixed inset-0 isolate z-50 bg-(--scrim)", className)}
      />
    </DialogPrimitive.Overlay>
  );
}

function estimatedDialogPanelRect(
  placement: "center" | "responsive-sheet" | "responsive-page",
  desktop: boolean,
): RectBox | null {
  if (typeof window === "undefined") return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw <= 0 || vh <= 0) return null;
  const width =
    placement === "responsive-page" && !desktop ? vw : Math.min(vw - 32, 460);
  const height =
    placement === "responsive-page" && !desktop ? vh : Math.min(vh - 64, 340);
  return {
    left: (vw - width) / 2,
    top: (vh - height) / 2,
    width,
    height,
  };
}

interface DialogAnimatedSurfaceProps extends React.ComponentProps<
  typeof DialogPrimitive.Content
> {
  showCloseButton: boolean;
  placement: "center" | "responsive-sheet" | "responsive-page";
  focusMode: boolean;
  animate: boolean;
  origin: "auto" | "center";
  adaptiveDensity: boolean;
  explicitTriggerRect: RectBox | null;
}

/** 仅在打开期间挂载：在挂载首帧锁定触发源点，使展开与收回始终对称沿同一源点运动。 */
function DialogAnimatedSurface({
  className,
  children,
  showCloseButton,
  placement,
  focusMode,
  animate,
  origin,
  adaptiveDensity,
  explicitTriggerRect,
  style,
  ...props
}: DialogAnimatedSurfaceProps) {
  const desktop = useDesktopLayout();
  const isPresent = useIsPresent();
  const [capturedOrigin] = React.useState<RectBox | null>(() => {
    if (origin !== "auto" || focusMode || !animate) return null;
    return explicitTriggerRect ?? consumeRecentTriggerOrigin();
  });

  const isMobileDrawer = !desktop && placement === "responsive-sheet";
  const isMobilePage = !desktop && placement === "responsive-page";

  const originMotion = computeDialogOriginOffset(
    !isMobileDrawer && !isMobilePage ? capturedOrigin : null,
    estimatedDialogPanelRect(placement, desktop),
  );

  const initialState = !animate
    ? false
    : isMobileDrawer
      ? { opacity: 0.96, y: "100%", x: 0, scale: 1 }
      : isMobilePage
        ? { opacity: 0, y: 18, x: 0, scale: 0.985 }
        : focusMode
          ? { opacity: 0, y: 4, x: 0, scale: 0.97 }
          : {
              opacity: 0,
              x: originMotion.offsetX,
              y: originMotion.offsetY,
              scale: originMotion.scale,
            };

  const enterTransition = !animate
    ? { duration: 0 }
    : isMobileDrawer
      ? DRAWER_ENTER_TRANSITION
      : focusMode
        ? DIALOG_FOCUS_ENTER_TRANSITION
        : DIALOG_SPRING;

  const exitState = !animate
    ? { opacity: 0, transition: { duration: 0 } }
    : isMobileDrawer
      ? { opacity: 0.96, y: "100%", transition: DRAWER_EXIT_TRANSITION }
      : isMobilePage
        ? {
            opacity: 0,
            y: 14,
            scale: 0.985,
            transition: DIALOG_EXIT_TRANSITION,
          }
        : focusMode
          ? {
              opacity: 0,
              y: 4,
              scale: 0.98,
              transition: DIALOG_FOCUS_EXIT_TRANSITION,
            }
          : {
              opacity: 0,
              x: originMotion.offsetX,
              y: originMotion.offsetY,
              scale: originMotion.scale,
              transition: DIALOG_EXIT_TRANSITION,
            };

  return (
    <DialogPortal forceMount>
      <DialogOverlay animate={animate} />
      {/*
        Portal 挂在 body 下，拿不到 .app-shell 的安全区 padding，必须自己
        处理有效视口：外层只负责居中与安全区留白（pointer-events-none 让
        空白处的点击继续落到遮罩上关闭弹窗），内容自身滚动。
      */}
      <div
        className={cn(
          "app-viewport pointer-events-none fixed inset-0 z-50 grid place-items-center p-4 pt-[calc(1rem+var(--safe-top,0px))] pr-[calc(1rem+var(--safe-right,0px))] pb-[calc(1rem+var(--safe-bottom,0px))] pl-[calc(1rem+var(--safe-left,0px))]",
          placement === "responsive-sheet" &&
            "max-md:items-end max-md:px-0 max-md:pb-0",
          placement === "responsive-page" && "max-md:p-0",
        )}
      >
        <DialogPrimitive.Content
          data-slot="dialog-content"
          data-placement={placement}
          asChild
          {...props}
        >
          <m.div
            initial={initialState}
            animate={{
              opacity: 1,
              x: 0,
              y: 0,
              scale: 1,
              transition: enterTransition,
            }}
            exit={exitState}
            style={{
              transformOrigin: isMobileDrawer
                ? "50% 100%"
                : isMobilePage || focusMode
                  ? "50% 50%"
                  : originMotion.transformOrigin,
              ...style,
            }}
            className={cn(
              "group/dialog-content bg-popover text-popover-foreground border-border/90 relative grid max-h-full w-full gap-4 overflow-y-auto overscroll-contain rounded-2xl border p-5 text-sm shadow-2xl will-change-[transform,opacity] outline-none md:max-w-sm",
              isPresent ? "pointer-events-auto" : "pointer-events-none",
              placement === "responsive-sheet" &&
                "max-md:rounded-b-none max-md:pb-[calc(1.25rem+var(--safe-bottom,0px))]",
              placement === "responsive-page" &&
                "max-md:h-full max-md:rounded-none max-md:border-0 max-md:pt-[calc(1rem+var(--safe-top,0px))] max-md:pr-[calc(1.25rem+var(--safe-right,0px))] max-md:pb-[calc(1.25rem+var(--safe-bottom,0px))] max-md:pl-[calc(1.25rem+var(--safe-left,0px))]",
              adaptiveDensity && "ui-density-adaptive",
              className,
            )}
          >
            {children}
            {showCloseButton && (
              <DialogPrimitive.Close data-slot="dialog-close" asChild>
                <Button
                  variant="ghost"
                  className="absolute top-2 right-2"
                  size="icon-sm"
                >
                  <XIcon />
                  <span className="sr-only">
                    <Trans>关闭</Trans>
                  </span>
                </Button>
              </DialogPrimitive.Close>
            )}
          </m.div>
        </DialogPrimitive.Content>
      </div>
    </DialogPortal>
  );
}

function DialogContent({
  showCloseButton = true,
  placement = "center",
  focusMode = false,
  animate = true,
  origin = "auto",
  adaptiveDensity = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
  placement?: "center" | "responsive-sheet" | "responsive-page";
  focusMode?: boolean;
  animate?: boolean;
  /** auto 自动沿最近触发按钮方向有界展开；center 强制居中轻缩放。 */
  origin?: "auto" | "center";
  adaptiveDensity?: boolean;
}) {
  const { open, triggerRect } = React.useContext(DialogMotionContext);

  return (
    <AnimatePresence>
      {open ? (
        <DialogAnimatedSurface
          key="dialog-surface"
          showCloseButton={showCloseButton}
          placement={placement}
          focusMode={focusMode}
          animate={animate}
          origin={origin}
          adaptiveDensity={adaptiveDensity}
          explicitTriggerRect={triggerRect}
          {...props}
        />
      ) : null}
    </AnimatePresence>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  surface = "muted",
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  surface?: "muted" | "plain";
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "border-border/80 flex flex-row gap-2 border-t md:justify-end max-md:[&>button]:min-w-0 max-md:[&>button]:flex-1",
        surface === "muted"
          ? "bg-canvas/75 -mx-5 -mb-5 rounded-b-2xl px-5 py-3.5 max-md:group-data-[placement=responsive-page]/dialog-content:-mb-[calc(1.25rem+var(--safe-bottom,0px))] max-md:group-data-[placement=responsive-page]/dialog-content:rounded-b-none max-md:group-data-[placement=responsive-page]/dialog-content:pb-[calc(0.875rem+var(--safe-bottom,0px))] max-md:group-data-[placement=responsive-sheet]/dialog-content:-mb-[calc(1.25rem+var(--safe-bottom,0px))] max-md:group-data-[placement=responsive-sheet]/dialog-content:rounded-b-none max-md:group-data-[placement=responsive-sheet]/dialog-content:pb-[calc(0.875rem+var(--safe-bottom,0px))]"
          : "pt-4",
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">
            <Trans>关闭</Trans>
          </Button>
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className,
      )}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm *:[a]:underline *:[a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
