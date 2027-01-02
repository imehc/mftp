import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Slot } from "radix-ui";
import * as React from "react";

import { useMaterialPopupTrigger } from "~/components/liquid-glass/popup/MaterialPopup";
import {
  type MaterialBackdrop,
  MaterialLayer,
  type MaterialTone,
} from "~/components/liquid-glass/surface/MaterialLayer";
import { TOUCH_TARGET_CLASS } from "~/lib/touch";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[background-color,color,border-color,box-shadow,transform] duration-150 ease-(--ease-ui-out) outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 motion-reduce:transform-none motion-reduce:transition-none dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-(--ui-icon-size)",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/88",
        soft: "bg-accent-soft text-primary hover:bg-primary hover:text-primary-foreground",
        outline:
          "border-border text-foreground bg-transparent hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-accent aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "text-muted-foreground hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/18 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/18 dark:hover:bg-destructive/28 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-(--ui-icon-size-xs)",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-(--ui-icon-size-sm)",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-(--ui-icon-size-xs)",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/** 移动端与粗指针下的实体尺寸补足，桌面精细指针完全不命中。 */
const TOUCH_BUTTON_SIZE_CLASS: Record<
  NonNullable<VariantProps<typeof buttonVariants>["size"]>,
  string
> = {
  default: "ui-touch:h-11 ui-touch:text-sm",
  lg: "ui-touch:h-11 ui-touch:text-sm",
  sm: "ui-touch:h-10 ui-touch:text-[13px]",
  xs: "ui-touch:h-9 ui-touch:text-xs",
  icon: "ui-touch:size-11",
  "icon-lg": "ui-touch:size-11",
  "icon-sm": "ui-touch:size-10",
  "icon-xs": "ui-touch:size-9",
};

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  fullWidth = false,
  keepMaterialOnDisable = false,
  materialBackdrop,
  density = "auto",
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    fullWidth?: boolean;
    /** 高频更新时保留装饰画布，实际禁用与无障碍语义仍由按钮控制。 */
    keepMaterialOnDisable?: boolean;
    /** 清透面板可与同页工具栏共用装饰色场，默认保留局部中性取样。 */
    materialBackdrop?: MaterialBackdrop;
    /** auto/adaptive 在触控布局呈现实体触控高度，default 保持桌面紧凑尺寸，row 在窄屏覆盖整行。 */
    density?: "auto" | "default" | "adaptive" | "row";
  }) {
  const Comp = asChild ? Slot.Root : "button";
  const popupTrigger = useMaterialPopupTrigger();
  const resolvedSize = size ?? "default";
  const hasMaterial =
    variant !== "ghost" && variant !== "link" && density !== "row";
  const tone: MaterialTone =
    variant === "default"
      ? "primary"
      : variant === "soft" ||
          variant === "secondary" ||
          variant === "destructive"
        ? variant
        : "neutral";

  return (
    <Comp
      data-slot="button"
      data-ui-control="button"
      data-variant={variant}
      data-size={resolvedSize}
      data-density={density}
      data-material-button={hasMaterial ? "" : undefined}
      className={cn(
        buttonVariants({ variant, size: resolvedSize }),
        (density === "auto" || density === "adaptive") &&
          TOUCH_BUTTON_SIZE_CLASS[resolvedSize],
        density === "row" && [
          TOUCH_TARGET_CLASS,
          "max-md:focus-visible:outline-ring w-full justify-start max-md:h-auto max-md:gap-2.5 max-md:rounded-none max-md:border-0 max-md:px-4 max-md:py-2.5 max-md:text-start max-md:text-sm max-md:whitespace-normal max-md:transition-none max-md:focus-visible:ring-0 max-md:focus-visible:outline-2 max-md:focus-visible:-outline-offset-2 max-md:active:not-aria-[haspopup]:scale-100 max-md:has-data-[icon=inline-end]:pr-4 max-md:has-data-[icon=inline-start]:pl-4",
          variant === "destructive"
            ? "max-md:hover:bg-destructive/10 max-md:focus-visible:bg-destructive/10 max-md:active:bg-destructive/10 dark:max-md:hover:bg-destructive/10 dark:max-md:focus-visible:bg-destructive/10 dark:max-md:active:bg-destructive/10 max-md:bg-transparent dark:max-md:bg-transparent"
            : "max-md:hover:bg-accent max-md:focus-visible:bg-accent max-md:active:bg-accent max-md:aria-pressed:bg-secondary dark:max-md:hover:bg-accent",
        ],
        fullWidth && "w-full md:w-auto",
        className,
      )}
      {...props}
    >
      {hasMaterial && !popupTrigger ? (
        <MaterialLayer
          variant="button"
          tone={tone}
          backdrop={materialBackdrop}
          disabled={
            !keepMaterialOnDisable &&
            (props.disabled ||
              props["aria-disabled"] === true ||
              props["aria-disabled"] === "true")
          }
        />
      ) : null}
      <Slot.Slottable>{children}</Slot.Slottable>
    </Comp>
  );
}

export { Button, buttonVariants };
