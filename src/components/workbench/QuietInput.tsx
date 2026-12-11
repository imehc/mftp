import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

/**
 * 无框速记输入条：仅以底部极细分割线承载，聚焦时切换为主色细线，
 * 弱化传统盒式表单存在感，适合快速录入待办、搜索、路径编辑。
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
        "border-border focus-within:border-primary flex min-h-10 items-center gap-2.5 border-b py-1.5 transition-colors",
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
        className="placeholder:text-muted-foreground/70 min-w-0 flex-1 bg-transparent text-sm outline-none"
        {...props}
      />
      {trailing ? (
        <span className="flex shrink-0 items-center gap-1">{trailing}</span>
      ) : null}
    </div>
  );
}

/** 行内无框编辑输入：常态融合于背景，悬停或聚焦时才显现轻底色。 */
export function InlineInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      autoComplete="off"
      spellCheck={false}
      className={cn(
        "placeholder:text-muted-foreground/70 hover:bg-accent/70 focus-visible:bg-accent focus-visible:ring-ring/40 h-8 min-w-0 rounded-md border border-transparent bg-transparent px-2 text-sm transition-colors outline-none focus-visible:ring-2",
        className,
      )}
      {...props}
    />
  );
}
