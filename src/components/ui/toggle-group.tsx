import { type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { m } from "motion/react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import * as React from "react";

import { MaterialLens } from "~/components/liquid-glass/lens/MaterialLens";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { toggleVariants } from "~/components/ui/toggle";
import { INDICATOR_SPRING } from "~/lib/motion";

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants> & {
    spacing?: number;
    orientation?: "horizontal" | "vertical";
    singleValue?: string;
    indicatorId?: string;
    glass?: boolean;
  }
>({
  size: "default",
  variant: "default",
  spacing: 2,
  orientation: "horizontal",
});

function ToggleGroup({
  className,
  variant,
  size,
  materialSize,
  spacing = 2,
  orientation = "horizontal",
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants> & {
    spacing?: number;
    orientation?: "horizontal" | "vertical";
    /** 显式复用 Tabs 的中性轨道，未指定时保留原有材质。 */
    materialSize?: "sm" | "md" | "lg";
  }) {
  const isSingle = props.type === "single";
  const liquid = useLiquidMaterialEffects();
  const glass = liquid && variant === "segmented" && !!materialSize;
  const singlePropValue = isSingle ? props.value : undefined;
  const singleDefaultValue = isSingle ? props.defaultValue : undefined;
  const [uncontrolledSingle, setUncontrolledSingle] = React.useState<
    string | undefined
  >(singleDefaultValue);
  const singleValue = isSingle
    ? (singlePropValue ?? uncontrolledSingle)
    : undefined;
  const indicatorId = React.useId();

  const forwardedProps = isSingle
    ? {
        ...props,
        onValueChange: (nextValue: string) => {
          if (singlePropValue === undefined) {
            setUncontrolledSingle(nextValue);
          }
          props.onValueChange?.(nextValue);
        },
      }
    : props;

  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      data-material-tabs={glass ? materialSize : undefined}
      data-glass-host={glass ? "" : undefined}
      data-material-segment={
        variant === "segmented" && isSingle ? "" : undefined
      }
      orientation={orientation}
      style={{ "--gap": spacing } as React.CSSProperties}
      className={cn(
        "group/toggle-group flex w-fit flex-row items-center gap-[--spacing(var(--gap))] rounded-lg data-vertical:flex-col data-vertical:items-stretch data-[size=sm]:rounded-[min(var(--radius-md),10px)]",
        variant === "segmented" && "relative isolate px-1",
        className,
      )}
      {...forwardedProps}
    >
      {variant === "segmented" && isSingle ? (
        <>
          {glass ? null : <MaterialLayer interactive={false} />}
          <MaterialLens
            value={singleValue}
            orientation={orientation}
            disabled={props.disabled}
            surface={glass ? "hybrid" : undefined}
          />
        </>
      ) : null}
      <ToggleGroupContext.Provider
        value={{
          variant,
          size,
          spacing,
          orientation,
          singleValue: variant === "segmented" ? singleValue : undefined,
          indicatorId:
            variant === "segmented" && isSingle ? indicatorId : undefined,
          glass,
        }}
      >
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  );
}

function ToggleGroupItem({
  className,
  children,
  variant = "default",
  size = "default",
  value,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext);
  const resolvedVariant = context.variant || variant;
  const hasIndicator =
    resolvedVariant === "segmented" &&
    Boolean(context.indicatorId) &&
    context.singleValue !== undefined;
  const isActive = hasIndicator && context.singleValue === value;
  const liquid = useLiquidMaterialEffects();

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={resolvedVariant}
      data-size={context.size || size}
      data-spacing={context.spacing}
      data-has-indicator={hasIndicator || undefined}
      data-material-toggle={resolvedVariant !== "segmented" ? "" : undefined}
      value={value}
      className={cn(
        "shrink-0 group-data-[spacing=0]/toggle-group:rounded-none group-data-[spacing=0]/toggle-group:px-2 focus:z-10 focus-visible:z-10 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-end]:pr-1.5 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-start]:pl-1.5 group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-lg group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-lg group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-lg group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-lg group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:border-l-0 group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:border-t-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-l group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-t",
        toggleVariants({
          variant: resolvedVariant,
          size: context.size || size,
        }),
        resolvedVariant === "segmented" &&
          "ui-touch:data-[state=on]:not-data-[has-indicator=true]:bg-background ui-touch:data-[state=on]:not-data-[has-indicator=true]:shadow-sm relative isolate h-10 bg-transparent shadow-none hover:bg-transparent data-[state=on]:bg-transparent data-[state=on]:shadow-none",
        className,
      )}
      {...props}
    >
      {isActive && context.indicatorId ? (
        liquid ? (
          <span
            data-glass-highlight=""
            data-material-highlight=""
            aria-hidden
            className={cn(
              "pointer-events-none absolute -z-10 rounded-[inherit]",
              context.glass
                ? "inset-0 bg-black/[0.075] dark:bg-black/[0.34]"
                : "bg-background ui-touch:inset-0 ui-touch:top-0 ui-touch:h-auto ui-touch:translate-y-0 inset-x-0 top-1/2 h-8 -translate-y-1/2 shadow-sm",
            )}
          >
            {context.glass ? null : <MaterialLayer interactive={false} />}
          </span>
        ) : (
          <m.span
            layoutId={context.indicatorId}
            transition={INDICATOR_SPRING}
            aria-hidden
            className="bg-background ui-touch:inset-0 ui-touch:top-0 ui-touch:h-auto ui-touch:translate-y-0 pointer-events-none absolute inset-x-0 top-1/2 -z-10 h-8 -translate-y-1/2 rounded-[inherit] shadow-sm"
          />
        )
      ) : null}
      {resolvedVariant !== "segmented" ? (
        <MaterialLayer disabled={props.disabled} />
      ) : null}
      {children}
    </ToggleGroupPrimitive.Item>
  );
}

export { ToggleGroup, ToggleGroupItem };
