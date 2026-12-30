import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import type { ComponentProps, ComponentType, ReactNode } from "react";

type SettingsIcon = ComponentType<{ className?: string }>;

/** 统一设置导航行：去除厚重灰底图标块，与 SettingsControl 共享紧凑行高、留白与分割线。 */
export function SettingsEntry({
  icon: Icon,
  title,
  description,
  className,
  ...props
}: Omit<ComponentProps<"button">, "title"> & {
  icon: SettingsIcon;
  title: ReactNode;
  description?: ReactNode;
}) {
  return (
    <button
      type="button"
      data-settings-row=""
      className={cn(
        "hover:bg-accent/60 active:bg-accent/75 focus-visible:ring-ring flex min-h-12 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {description ? (
          <span className="app-description mt-0.5 block">{description}</span>
        ) : null}
      </span>
      <ChevronRight className="text-muted-foreground/60 size-4 shrink-0" />
    </button>
  );
}

/** 只读信息行：与导航行、配置行共享紧凑行高与线性图标语言。 */
export function SettingsInfoRow({
  icon: Icon,
  title,
  value,
}: {
  icon: SettingsIcon;
  title: ReactNode;
  value: ReactNode;
}) {
  return (
    <div
      data-settings-row=""
      className="flex min-h-12 items-center gap-3 px-3.5 py-2.5"
    >
      <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <span className="min-w-0 flex-1 text-sm">{title}</span>
      <span className="text-muted-foreground shrink-0 text-xs font-medium tabular-nums">
        {value}
      </span>
    </div>
  );
}

/** 设置分组容器：统一分组标题、可选说明与内部 1px 柔和分割线。 */
export function SettingsGroup({
  title,
  description,
  action,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("@container/settings min-w-0", className)}>
      <div
        data-slot="settings-group-header"
        className="mb-1.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5 px-1"
      >
        <div className="min-w-0 flex-1">
          <h2
            data-slot="settings-group-title"
            className="text-muted-foreground text-xs font-medium tracking-wide"
          >
            {title}
          </h2>
          {description ? (
            <p className="app-description mt-0.5">{description}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div
        data-slot="settings-group"
        className="border-border/80 bg-card/70 divide-border/70 divide-y overflow-hidden rounded-xl border"
      >
        {children}
      </div>
    </section>
  );
}
