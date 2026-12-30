import { ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "~/components/ui/button";

/** 设置行内嵌菜单触发器：与 SelectTrigger 共享同一柔和微填充表面、轻描边与紧凑字号。 */
export default function SettingMenuTrigger({
  label,
  children,
  ...props
}: ComponentProps<typeof Button> & { label: ReactNode }) {
  return (
    <Button
      {...props}
      type="button"
      variant="outline"
      data-settings-menu-trigger=""
      // 设置值允许换行，表面高度由完整标签决定。
      density="default"
      className="border-border/80 bg-muted/40 hover:border-border hover:bg-muted/55 ui-touch:min-h-11 h-auto min-h-8 w-full max-w-full justify-between py-2 pr-2.5 pl-3 text-left text-base font-normal whitespace-normal md:w-44 md:py-1 md:pr-2 md:pl-2.5 md:text-xs"
    >
      {children}
      <span className="min-w-0 wrap-break-word">{label}</span>
      <ChevronDown aria-hidden className="text-muted-foreground size-3.5" />
    </Button>
  );
}
