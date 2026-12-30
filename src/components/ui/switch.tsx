import { cn } from "cn";
import { Switch as SwitchPrimitive } from "radix-ui";
import * as React from "react";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { MaterialSwitch } from "~/components/liquid-glass/switch/MaterialSwitch";
import { useLiquidSwitchDrag } from "~/components/liquid-glass/switch/use-liquid-switch-drag";

function Switch({
  className,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
  onClick,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  const gesture = useLiquidSwitchDrag(props.disabled);
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer bg-input focus-visible:ring-ring/50 data-[state=checked]:bg-primary ui-touch:h-6 ui-touch:w-11 ui-touch:after:absolute ui-touch:after:-inset-2.5 relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent shadow-xs transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
        gesture.active && "touch-none",
        className,
      )}
      {...props}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        if (!event.defaultPrevented) gesture.pointerDown(event);
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        if (!event.defaultPrevented) gesture.pointerMove(event);
      }}
      onPointerUp={(event) => {
        onPointerUp?.(event);
        gesture.pointerEnd(event);
      }}
      onPointerCancel={(event) => {
        onPointerCancel?.(event);
        gesture.pointerEnd(event);
      }}
      onLostPointerCapture={(event) => {
        onLostPointerCapture?.(event);
        gesture.pointerEnd(event);
      }}
      onClick={(event) => {
        if (!gesture.consumeClick(event)) onClick?.(event);
      }}
    >
      <MaterialSwitch
        interaction={gesture.interaction}
        subscribeInvalidate={gesture.subscribeInvalidate}
      />
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="bg-background ui-touch:size-5 ui-touch:data-[state=checked]:translate-x-5 pointer-events-none block size-4 rounded-full shadow-sm ring-0 transition-transform duration-180 ease-(--ease-ui-switch) data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0 motion-reduce:transition-none"
      >
        <MaterialLayer disabled={props.disabled} />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
}

export { Switch };
