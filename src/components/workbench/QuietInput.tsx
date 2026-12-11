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
        "border-border/85 bg-muted/35 hover:border-border focus-within:border-primary/60 focus-within:bg-background focus-within:ring-ring/25 flex min-h-9 items-center gap-2 rounded-lg border px-2.5 transition-colors focus-within:ring-2",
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
        className="placeholder:text-muted-foreground/70 min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none"
        {...props}
      />
      {trailing ? (
        <span className="flex shrink-0 items-center gap-1">{trailing}</span>
      ) : null}
    </div>
  );
}

/** 行内轻编辑输入：常态柔和融入容器，悬停与聚焦时显露统一细描边。 */
export function InlineInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      autoComplete="off"
      spellCheck={false}
      className={cn(
        "placeholder:text-muted-foreground/70 hover:border-border/80 hover:bg-muted/40 focus-visible:border-primary/60 focus-visible:bg-background focus-visible:ring-ring/25 h-8 min-w-0 rounded-lg border border-transparent bg-transparent px-2 text-sm transition-colors outline-none focus-visible:ring-2",
        className,
      )}
      {...props}
    />
  );
}
