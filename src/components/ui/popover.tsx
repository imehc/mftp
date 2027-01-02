import { cn } from "cn";
import { Popover as PopoverPrimitive, Slot } from "radix-ui";
import * as React from "react";

import {
  MaterialPopupAnchor,
  MaterialPopupProvider,
  MaterialPopupSurface,
  MaterialPopupTriggerScope,
} from "~/components/liquid-glass/popup/MaterialPopup";
import { useLiquidPageScope } from "~/components/workbench/LiquidPageScope";

function Popover({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return (
    <MaterialPopupProvider>
      <PopoverPrimitive.Root data-slot="popover" {...props} />
    </MaterialPopupProvider>
  );
}

function PopoverTrigger({
  children,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return (
    <MaterialPopupTriggerScope>
      <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props}>
        <MaterialPopupAnchor />
        <Slot.Slottable>{children}</Slot.Slottable>
      </PopoverPrimitive.Trigger>
    </MaterialPopupTriggerScope>
  );
}

function PopoverContent({
  className,
  children,
  align = "center",
  sideOffset = 4,
  adaptiveDensity = true,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & {
  adaptiveDensity?: boolean;
}) {
  const liquidPage = useLiquidPageScope();

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        data-liquid-page={liquidPage ? "" : undefined}
        data-material-surface=""
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "bg-popover text-popover-foreground ring-foreground/10 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 motion-safe:data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 motion-safe:data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 z-50 flex w-72 origin-(--radix-popover-content-transform-origin) flex-col gap-2.5 rounded-lg p-2.5 text-sm shadow-md ring-1 outline-hidden data-closed:duration-130 data-closed:ease-(--ease-ui-out) data-open:duration-180 data-open:ease-(--ease-ui-out) motion-reduce:animate-none",
          adaptiveDensity && "ui-density-adaptive",
          className,
        )}
        {...props}
      >
        {children}
        <MaterialPopupSurface />
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

function PopoverAnchor({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;
}

function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="popover-header"
      className={cn("flex flex-col gap-0.5 text-sm", className)}
      {...props}
    />
  );
}

function PopoverTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return (
    <div
      data-slot="popover-title"
      className={cn("font-medium", className)}
      {...props}
    />
  );
}

function PopoverDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="popover-description"
      className={cn("text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
};
