import { DEFAULT_SURFACE } from "@mftp/liquid-glass/glass-surface";
import { cn } from "cn";
import { m } from "motion/react";
import { Tabs as TabsPrimitive } from "radix-ui";
import * as React from "react";

import { MaterialLens } from "~/components/liquid-glass/lens/MaterialLens";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { INDICATOR_SPRING } from "~/lib/motion";
import { TOUCH_TARGET_CLASS } from "~/lib/touch";

const TabsDensityContext = React.createContext<"default" | "adaptive">(
  "default",
);
const TabsVariantContext = React.createContext<"default" | "line">("default");
const TabsGlassContext = React.createContext(false);
const TabsValueContext = React.createContext<{
  value: string | undefined;
  indicatorId: string;
}>({
  value: undefined,
  indicatorId: "tabs-indicator",
});

function Tabs({
  className,
  value: valueProp,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState<
    string | undefined
  >(defaultValue);
  const value = valueProp ?? uncontrolledValue;
  const indicatorId = React.useId();

  function handleValueChange(nextValue: string) {
    if (valueProp === undefined) {
      setUncontrolledValue(nextValue);
    }
    onValueChange?.(nextValue);
  }

  return (
    <TabsValueContext.Provider value={{ value, indicatorId }}>
      <TabsPrimitive.Root
        data-slot="tabs"
        value={valueProp}
        defaultValue={defaultValue}
        onValueChange={handleValueChange}
        className={cn("flex flex-col gap-2", className)}
        {...props}
      />
    </TabsValueContext.Provider>
  );
}

function TabsList({
  className,
  density = "default",
  variant = "default",
  size,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  density?: "default" | "adaptive";
  variant?: "default" | "line";
  /** 液态模式采用官方分段高度；未指定时保留现有控件几何。 */
  size?: "sm" | "md" | "lg";
}) {
  const { value } = React.useContext(TabsValueContext);
  const liquid = useLiquidMaterialEffects();
  const glass = liquid && variant === "default" && size !== undefined;
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-density={density}
      data-variant={variant}
      data-material-segment={variant === "default" ? "" : undefined}
      data-material-tabs={glass ? size : undefined}
      data-glass-host={glass ? "" : undefined}
      className={cn(
        "text-muted-foreground inline-flex w-fit items-center justify-center rounded-lg",
        variant === "line"
          ? "gap-1 rounded-none bg-transparent p-0"
          : density === "default"
            ? "bg-muted h-8 p-[3px]"
            : "px-[3px]",
        variant === "line" && density === "default" && "h-8",
        className,
      )}
      {...props}
    >
      {variant === "default" ? (
        <>
          {glass ? null : <MaterialLayer interactive={false} />}
          <MaterialLens
            value={value}
            surface={glass ? DEFAULT_SURFACE : undefined}
          />
        </>
      ) : null}
      <TabsDensityContext.Provider value={density}>
        <TabsVariantContext.Provider value={variant}>
          <TabsGlassContext.Provider value={glass}>
            {children}
          </TabsGlassContext.Provider>
        </TabsVariantContext.Provider>
      </TabsDensityContext.Provider>
    </TabsPrimitive.List>
  );
}

function TabsTrigger({
  className,
  children,
  value,
  onPointerDown,
  onKeyDown,
  onBlur,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const density = React.useContext(TabsDensityContext);
  const variant = React.useContext(TabsVariantContext);
  const tabsValue = React.useContext(TabsValueContext);
  const [pointerFocus, setPointerFocus] = React.useState(false);
  const isActive = tabsValue.value !== undefined && tabsValue.value === value;
  const hasIndicator = tabsValue.value !== undefined;
  const liquid = useLiquidMaterialEffects();
  const glass = React.useContext(TabsGlassContext);

  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      data-pointer-focus={pointerFocus || undefined}
      data-has-indicator={hasIndicator || undefined}
      value={value}
      // Radix 会主动 focus；部分浏览器因此把鼠标点击也判为 focus-visible。
      // 只抑制这次指针焦点的环，后续键盘操作立即恢复提示，不主动 blur。
      onPointerDown={(event) => {
        setPointerFocus(true);
        onPointerDown?.(event);
      }}
      onKeyDown={(event) => {
        setPointerFocus(false);
        onKeyDown?.(event);
      }}
      onBlur={(event) => {
        setPointerFocus(false);
        onBlur?.(event);
      }}
      className={cn(
        "text-foreground focus-visible:ring-ring/50 relative isolate inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] [-webkit-tap-highlight-color:transparent] focus-visible:ring-[3px] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
        "data-[pointer-focus=true]:focus-visible:ring-0",
        variant === "default" &&
          !hasIndicator &&
          "data-[state=active]:bg-background data-[state=active]:shadow-sm",
        variant === "line" &&
          "text-muted-foreground data-[state=active]:text-foreground rounded-none border-0 border-b-2 border-b-transparent px-3",
        variant === "line" &&
          !hasIndicator &&
          "data-[state=active]:border-b-primary",
        density === "adaptive" && TOUCH_TARGET_CLASS,
        className,
      )}
      {...props}
    >
      {isActive ? (
        variant === "line" ? (
          <m.span
            layoutId={tabsValue.indicatorId}
            transition={INDICATOR_SPRING}
            aria-hidden
            className="bg-primary pointer-events-none absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full"
          />
        ) : liquid ? (
          <span
            data-glass-highlight=""
            data-material-highlight=""
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-0 -z-10 rounded-[inherit]",
              glass
                ? "bg-black/[0.075] dark:bg-black/[0.34]"
                : "bg-background shadow-sm",
            )}
          >
            {glass ? null : <MaterialLayer interactive={false} />}
          </span>
        ) : (
          <m.span
            layoutId={tabsValue.indicatorId}
            transition={INDICATOR_SPRING}
            aria-hidden
            className="bg-background pointer-events-none absolute inset-0 -z-10 rounded-[inherit] shadow-sm"
          />
        )
      ) : null}
      {children}
    </TabsPrimitive.Trigger>
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
