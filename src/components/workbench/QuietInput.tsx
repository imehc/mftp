import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

/**
 * 统一轻边界速记输入条：采用与常规控件一致的圆角、柔和底色和 1px 细描边，
 * 聚焦时点亮主色细边，既克制紧凑又与周围下拉、列表保持统一视觉语言。
 */
export function CaptureLine({
  leading,
  trailing,
  className,
  ...props
}: Omit<ComponentProps<"input">, "className"> & {
  leading?: ReactNode;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="capture-line"
      className={cn(
        "border-border/85 bg-muted/35 hover:border-border focus-within:border-primary/60 focus-within:bg-background focus-within:ring-ring/25 ui-touch:min-h-11 ui-touch:px-3 flex min-h-9 items-center gap-2 rounded-lg border px-2.5 transition-colors focus-within:ring-2",
        className,
      )}
    >
      {leading ? (
        <span className="text-muted-foreground flex shrink-0 items-center">
          {leading}
        </span>
      ) : null}
      <input
        data-slot="input"
        autoComplete="off"
        spellCheck={false}
        className="placeholder:text-muted-foreground/70 min-w-0 flex-1 bg-transparent py-1.5 text-base outline-none md:text-sm"
        {...props}
      />
      {trailing ? (
        <span className="flex shrink-0 items-center gap-1">{trailing}</span>
      ) : null}
    </div>
  );
}
