import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { ListFilter } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { FieldGroup } from "~/components/ui/field";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";

type FilterPopoverProps = Pick<
  ComponentProps<typeof PopoverContent>,
  "className" | "side"
> & {
  label: string;
  count: number;
  compact?: boolean;
  canClear?: boolean;
  onClear: () => void;
  children: ReactNode;
};

/** 搜索旁的筛选入口。计数不参与排版，清除操作始终占用同一行。 */
export function FilterPopover({
  label,
  count,
  compact,
  canClear = count > 0,
  onClear,
  children,
  className,
  ...contentProps
}: FilterPopoverProps) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          data-filter-trigger=""
          variant={count ? "soft" : "outline"}
          size={compact ? "icon-sm" : "icon"}
          className="relative"
          aria-label={label}
          aria-description={count ? t`已启用筛选条件` : undefined}
          title={label}
        >
          <ListFilter aria-hidden />
          {count > 0 && (
            <span
              aria-hidden
              className="bg-primary text-primary-foreground pointer-events-none absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[0.6875rem] leading-none tabular-nums"
            >
              {count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        data-search-filters=""
        aria-label={label}
        align="end"
        className={cn(
          "max-h-(--radix-popover-content-available-height) w-76 max-w-[calc(100vw-2rem)] p-0",
          className,
        )}
        {...contentProps}
      >
        {/* 玻璃裁切跟随可视区。内部表单滚动时，末项仍可见且可点击。 */}
        <div
          data-glass-list=""
          className="min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain rounded-[inherit]"
        >
          <FieldGroup
            density="compact"
            className="app-scroll-safe-end overflow-clip p-3"
          >
            {children}
            <Button
              data-glass-item=""
              type="button"
              variant="outline"
              size="sm"
              keepMaterialOnDisable
              disabled={!canClear}
              onClick={(event) => {
                // 清除后按钮禁用，先把键盘焦点交还给仍然打开的面板。
                event.currentTarget
                  .closest<HTMLElement>("[data-search-filters]")
                  ?.focus({ preventScroll: true });
                onClear();
              }}
            >
              <span className="group-disabled/button:opacity-50">
                <Trans>清除筛选</Trans>
              </span>
            </Button>
          </FieldGroup>
        </div>
      </PopoverContent>
    </Popover>
  );
}
