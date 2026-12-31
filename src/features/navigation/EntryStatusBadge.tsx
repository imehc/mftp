import { cn } from "cn";

const dotClass = {
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-destructive",
  muted: "bg-muted-foreground/50",
} as const;

export type EntryStatusTone = keyof typeof dotClass;

export type EntryStatusVariant = "trailing" | "overlay";

/**
 * 侧栏导航项的状态徽标：展开时显示在行右侧，折叠时叠在图标右上角。
 * 只做状态提示，不单独提供点击入口。
 */
export default function EntryStatusBadge({
  tone,
  label,
  status,
  variant = "trailing",
  count,
  countFirst = false,
}: {
  tone: EntryStatusTone;
  label: string;
  status: string;
  variant?: EntryStatusVariant;
  count?: number;
  countFirst?: boolean;
}) {
  if (variant === "overlay") {
    return (
      <span
        role="img"
        data-entry-status={status}
        aria-label={label}
        title={label}
        className="pointer-events-none absolute -top-0.5 -right-0.5 inline-flex shrink-0 items-center"
      >
        <span
          aria-hidden
          className={cn(
            "ring-sidebar size-2 rounded-full ring-2",
            dotClass[tone],
          )}
        />
      </span>
    );
  }

  return (
    <span
      role="img"
      data-entry-status={status}
      aria-label={label}
      title={label}
      className="pointer-events-none ml-auto inline-flex shrink-0 items-center gap-1"
    >
      <span aria-hidden className={cn("size-2 rounded-full", dotClass[tone])} />
      {count && count > 0 ? (
        <span
          className={cn(
            "text-muted-foreground text-[11px] tabular-nums",
            countFirst && "order-first",
          )}
        >
          {count}
        </span>
      ) : null}
    </span>
  );
}
