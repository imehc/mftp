"use client";

import { cn } from "cn";
import { AnimatePresence, m, useIsPresent } from "motion/react";
import { AlertDialog as AlertDialogPrimitive } from "radix-ui";
import * as React from "react";

import { MaterialDialogSurface } from "~/components/liquid-glass/dialog/MaterialDialogSurface";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import {
  useLiquidPageActive,
  useLiquidPageScope,
} from "~/components/workbench/LiquidPageScope";
import { MaterialEntrance } from "~/components/workbench/MaterialEntrance";
import { MaterialPortalBoundary } from "~/components/workbench/MaterialPortalBoundary";
import {
  computeDialogOriginOffset,
  DIALOG_EXIT_TRANSITION,
  DIALOG_FOCUS_ENTER_TRANSITION,
  DIALOG_FOCUS_EXIT_TRANSITION,
  DIALOG_SPRING,
  LIQUID_OVERLAY_ENTER_TRANSITION,
  LIQUID_OVERLAY_EXIT_TRANSITION,
  OVERLAY_ENTER_TRANSITION,
  OVERLAY_EXIT_TRANSITION,
  type RectBox,
} from "~/lib/motion";
import { isMobilePlatform } from "~/lib/platform";
import {
  consumeRecentTriggerOrigin,
  recordTriggerElement,
} from "~/lib/trigger-origin";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

interface AlertDialogMotionContextValue {
  open: boolean;
  triggerRect: RectBox | null;
  setTriggerRect: (rect: RectBox | null) => void;
}

const AlertDialogMotionContext =
  React.createContext<AlertDialogMotionContextValue>({
    open: false,
    triggerRect: null,
    setTriggerRect: () => {},
  });

function AlertDialog({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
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
    <AlertDialogMotionContext.Provider
      value={{ open, triggerRect, setTriggerRect }}
    >
      <AlertDialogPrimitive.Root
        data-slot="alert-dialog"
        open={open}
        onOpenChange={handleOpenChange}
        {...props}
      />
    </AlertDialogMotionContext.Provider>
  );
}

function AlertDialogTrigger({
  onPointerDown,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Trigger>) {
  const { setTriggerRect } = React.useContext(AlertDialogMotionContext);

  return (
    <AlertDialogPrimitive.Trigger
      data-slot="alert-dialog-trigger"
      onPointerDown={(event) => {
        const rect = recordTriggerElement(event.currentTarget);
        if (rect) setTriggerRect(rect);
        onPointerDown?.(event);
      }}
      {...props}
    />
  );
}

function AlertDialogPortal({
  children,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Portal>) {
  return (
    <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props}>
      <MaterialPortalBoundary>{children}</MaterialPortalBoundary>
    </AlertDialogPrimitive.Portal>
  );
}

function AlertDialogOverlay({
  className,
  style,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Overlay>) {
  const isPresent = useIsPresent();
  const liquid = useLiquidMaterialEffects();

  return (
    <AlertDialogPrimitive.Overlay
      data-slot="alert-dialog-overlay"
      asChild
      style={{
        ...(isPresent ? undefined : { pointerEvents: "none" }),
        ...style,
      }}
      {...props}
    >
      <m.div
        initial={{ opacity: 0 }}
        animate={{
          opacity: 1,
          transition: liquid
            ? LIQUID_OVERLAY_ENTER_TRANSITION
            : OVERLAY_ENTER_TRANSITION,
        }}
        exit={{
          opacity: 0,
          transition: liquid
            ? LIQUID_OVERLAY_EXIT_TRANSITION
            : OVERLAY_EXIT_TRANSITION,
        }}
        className={cn("fixed inset-0 z-50 bg-(--scrim)", className)}
      />
    </AlertDialogPrimitive.Overlay>
  );
}

function estimatedAlertPanelRect(): RectBox | null {
  if (typeof window === "undefined") return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw <= 0 || vh <= 0) return null;
  const width = Math.min(vw - 32, 384);
  const height = Math.min(vh - 64, 220);
  return {
    left: (vw - width) / 2,
    top: (vh - height) / 2,
    width,
    height,
  };
}

interface AlertDialogAnimatedSurfaceProps extends React.ComponentProps<
  typeof AlertDialogPrimitive.Content
> {
  size: "default" | "sm";
  origin: "auto" | "center";
  adaptiveDensity: boolean;
  explicitTriggerRect: RectBox | null;
}

/** 移动端（含横屏）和窄窗口原地淡入淡出，桌面端保留触发源点。 */
function AlertDialogAnimatedSurface({
  className,
  size,
  origin,
  adaptiveDensity,
  explicitTriggerRect,
  style,
  children,
  ...props
}: AlertDialogAnimatedSurfaceProps) {
  const isPresent = useIsPresent();
  const desktop = useDesktopLayout();
  const liquid = useLiquidMaterialEffects();
  const active = useLiquidPageActive();
  const paneLiquid = liquid || active;
  const centered = !desktop || isMobilePlatform();
  const [capturedOrigin] = React.useState<RectBox | null>(() => {
    const recent = consumeRecentTriggerOrigin();
    if (centered || origin !== "auto") return null;
    return explicitTriggerRect ?? recent;
  });

  const offset = centered
    ? null
    : computeDialogOriginOffset(capturedOrigin, estimatedAlertPanelRect());
  const hidden = {
    opacity: 0,
    x: paneLiquid ? 0 : (offset?.offsetX ?? 0),
    y: paneLiquid ? 0 : (offset?.offsetY ?? 0),
    scale: paneLiquid ? 0.92 : (offset?.scale ?? 1),
  };

  const liquidPage = useLiquidPageScope();

  return (
    <AlertDialogPortal forceMount>
      <AlertDialogOverlay />
      <div className="app-viewport pointer-events-none fixed inset-0 z-50 grid grid-rows-[minmax(0,1fr)] place-items-center p-4 pt-[calc(1rem+var(--safe-top,0px))] pr-[calc(1rem+var(--safe-right,0px))] pb-[calc(1rem+var(--safe-bottom,0px))] pl-[calc(1rem+var(--safe-left,0px))]">
        <AlertDialogPrimitive.Content
          data-slot="alert-dialog-content"
          data-liquid-page={liquidPage ? "" : undefined}
          data-material-surface=""
          data-size={size}
          asChild
          {...props}
        >
          <MaterialEntrance
            data-material-portal-region=""
            initial={hidden}
            animate={{
              opacity: 1,
              x: 0,
              y: 0,
              scale: 1,
              transition: liquid
                ? {
                    scale: { type: "spring", stiffness: 256, damping: 19.2 },
                    opacity: { duration: 0.2, ease: "easeOut" },
                  }
                : centered
                  ? DIALOG_FOCUS_ENTER_TRANSITION
                  : DIALOG_SPRING,
            }}
            exit={{
              ...hidden,
              scale: liquid ? 0.97 : hidden.scale,
              transition: liquid
                ? { duration: 0.15, ease: [0.23, 1, 0.32, 1] }
                : centered
                  ? DIALOG_FOCUS_EXIT_TRANSITION
                  : DIALOG_EXIT_TRANSITION,
            }}
            style={{
              transformOrigin: liquid
                ? "50% 50%"
                : (offset?.transformOrigin ?? "50% 50%"),
              ...style,
            }}
            className={cn(
              "group/alert-dialog-content bg-popover text-popover-foreground ring-foreground/10 relative grid max-h-full w-full gap-4 overflow-y-auto overscroll-contain rounded-xl p-4 ring-1 will-change-[transform,opacity] outline-none data-[size=default]:max-w-sm data-[size=sm]:max-w-xs",
              isPresent ? "pointer-events-auto" : "pointer-events-none",
              adaptiveDensity && "ui-density-adaptive",
              className,
            )}
          >
            <MaterialDialogSurface />
            {children}
          </MaterialEntrance>
        </AlertDialogPrimitive.Content>
      </div>
    </AlertDialogPortal>
  );
}

function AlertDialogContent({
  size = "default",
  origin = "auto",
  adaptiveDensity = true,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  size?: "default" | "sm";
  /** auto 自动沿最近触发按钮方向有界展开；center 强制居中轻缩放。 */
  origin?: "auto" | "center";
  adaptiveDensity?: boolean;
}) {
  const { open, triggerRect } = React.useContext(AlertDialogMotionContext);

  return (
    <AnimatePresence>
      {open ? (
        <AlertDialogAnimatedSurface
          key="alert-dialog-surface"
          size={size}
          origin={origin}
          adaptiveDensity={adaptiveDensity}
          explicitTriggerRect={triggerRect}
          {...props}
        />
      ) : null}
    </AnimatePresence>
  );
}

function AlertDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn(
        "grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center group-data-[size=default]/alert-dialog-content:place-items-start group-data-[size=default]/alert-dialog-content:text-left has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-4 md:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        "bg-muted/50 -mx-4 -mb-4 flex flex-row gap-2 rounded-b-xl border-t p-4 md:justify-end max-md:[&>button]:min-w-0 max-md:[&>button]:flex-1",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogMedia({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-media"
      className={cn(
        "bg-muted mb-2 inline-flex size-10 items-center justify-center rounded-md md:group-data-[size=default]/alert-dialog-content:row-span-2 *:[svg:not([class*='size-'])]:size-6",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn(
        "font-heading text-base font-medium md:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm leading-relaxed text-pretty *:[a]:underline *:[a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogAction({
  className,
  variant = "default",
  size = "default",
  density,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "density">) {
  return (
    <Button variant={variant} size={size} density={density} asChild>
      <AlertDialogPrimitive.Action
        data-slot="alert-dialog-action"
        className={cn(className)}
        {...props}
      />
    </Button>
  );
}

function AlertDialogCancel({
  className,
  variant = "outline",
  size = "default",
  density,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel> &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "density">) {
  return (
    <Button variant={variant} size={size} density={density} asChild>
      <AlertDialogPrimitive.Cancel
        data-slot="alert-dialog-cancel"
        className={cn(className)}
        {...props}
      />
    </Button>
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
};
