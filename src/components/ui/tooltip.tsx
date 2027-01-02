"use client";

import { cn } from "cn";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import * as React from "react";

import { useLiquidPageScope } from "~/components/workbench/LiquidPageScope";
import { isDesktopPlatform } from "~/lib/platform";
import { useSettingsStore } from "~/store/settings";

function TooltipProvider({
  delayDuration = 280,
  skipDelayDuration = 350,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      skipDelayDuration={skipDelayDuration}
      {...props}
    />
  );
}

function Tooltip({
  liquidMode = "off",
  open,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root> & {
  liquidMode?: "off" | "essential";
}) {
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const page = useLiquidPageScope();
  const desktopLiquid = liquid && isDesktopPlatform();
  const essential = page && liquidMode === "essential";
  // 工具提示是悬停时的辅助提示；在纯触摸设备上 Radix 会在点按时
  //（通过聚焦）弹出，反而碍事 —— 因此在那里保持关闭。
  const [isTouchOnly] = React.useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(hover: none)").matches,
  );
  const enabled = !isTouchOnly && (!desktopLiquid || essential);
  const eligible = enabled && open !== false;
  const [uncontrolled, setUncontrolled] = React.useState({
    eligible,
    open: eligible && defaultOpen,
  });
  // 材质与调用方的显示资格可以变化，Radix 始终接收布尔值，避免控制模式往返切换。
  if (uncontrolled.eligible !== eligible) {
    setUncontrolled({ eligible, open: false });
  }

  function handleOpenChange(next: boolean) {
    if (open === undefined)
      setUncontrolled({ eligible, open: eligible && next });
    onOpenChange?.(next);
  }

  return (
    <TooltipPrimitive.Root
      data-slot="tooltip"
      {...props}
      {...(desktopLiquid && essential ? { delayDuration: 500 } : {})}
      open={enabled && (open ?? (uncontrolled.eligible && uncontrolled.open))}
      onOpenChange={handleOpenChange}
    />
  );
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent({
  className,
  sideOffset = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  const liquidPage = useLiquidPageScope();
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        data-liquid-page={liquidPage ? "" : undefined}
        sideOffset={sideOffset}
        className={cn(
          "bg-foreground text-background data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 motion-safe:data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 motion-safe:data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-md px-3 py-1.5 text-xs has-data-[slot=kbd]:pr-1.5 data-closed:duration-100 data-closed:ease-(--ease-ui-out) **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:duration-140 data-[state=delayed-open]:ease-(--ease-ui-out) data-[state=instant-open]:animate-none motion-reduce:animate-none",
          className,
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="bg-foreground fill-foreground z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px]" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
