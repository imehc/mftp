import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Search, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { MaterialLayer } from "~/components/liquid-glass/surface/MaterialLayer";
import { useSettingsStore } from "~/store/settings";

/**
 * 全站统一搜索输入条：
 * - 与常规 Input / SelectTrigger 共享同一轻描边、淡底色（bg-muted/35 border-border/80）与聚焦高亮；
 * - Flex 排布彻底避免搜索图标与占位文字重叠，内置清空按钮与移动端 16px 字号下限；
 * - 支持自定义左侧图标与右侧扩展插槽（如音乐 BV 标与提交键、诗词范围下拉）。
 */
export function SearchInput({
  value,
  onValueChange,
  onClear,
  leading,
  trailing,
  clearable = true,
  clearLabel,
  materialVariant = "control",
  size = "default",
  variant = "default",
  className,
  inputClassName,
  disabled,
  ref,
  onChange,
  ...props
}: Omit<ComponentProps<"input">, "value" | "type" | "size"> & {
  value: string;
  onValueChange?: (value: string) => void;
  onClear?: () => void;
  leading?: ReactNode;
  trailing?: ReactNode;
  clearable?: boolean;
  clearLabel?: string;
  inputClassName?: string;
  materialVariant?: "control" | "field";
  size?: "default" | "sm";
  /** 命令面板保留原紧凑搜索头，仅液态模式启用字段材质。 */
  variant?: "default" | "command";
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const command = variant === "command";
  const materialEnabled = !command || liquid;
  const clearText = clearLabel ?? t`清除搜索`;

  function handleClear() {
    if (onClear) {
      onClear();
    } else {
      onValueChange?.("");
    }
  }

  return (
    <div
      data-slot="search-input"
      data-size={command ? undefined : size}
      data-variant={command ? "command" : undefined}
      data-ui-control={
        materialEnabled && materialVariant === "field"
          ? "input-group"
          : undefined
      }
      data-disabled={disabled ? "true" : undefined}
      className={cn(
        "flex w-full min-w-0 items-center data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
        command
          ? "border-border shrink-0 gap-2 border-b px-3 py-1.5 md:gap-2.5 md:px-3.5 md:py-2.5"
          : [
              "border-border/80 bg-muted/35 hover:border-border hover:bg-muted/55 focus-within:border-primary/60 focus-within:bg-background focus-within:ring-primary/15 ui-touch:px-3 gap-2 rounded-lg border px-2.5 transition-[background-color,border-color,box-shadow] focus-within:ring-2",
              size === "sm" ? "ui-touch:h-10 h-7" : "ui-touch:h-11 h-8",
            ],
        className,
      )}
    >
      {materialEnabled ? (
        <MaterialLayer variant={materialVariant} interactive={false} />
      ) : null}
      <span className="text-muted-foreground flex shrink-0 items-center">
        {leading ?? <Search aria-hidden className="size-3.5" />}
      </span>
      <input
        ref={ref}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        data-slot={command && !liquid ? "input" : "search-input-control"}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onValueChange?.(event.target.value);
          onChange?.(event);
        }}
        className={cn(
          "min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden",
          command
            ? "placeholder:text-muted-foreground/75 md:text-sm"
            : "placeholder:text-muted-foreground/70 h-full md:text-xs",
          inputClassName,
        )}
        {...props}
      />
      {clearable && value && !disabled ? (
        <button
          type="button"
          onClick={handleClear}
          aria-label={clearText}
          title={clearText}
          className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring ui-touch:size-8 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}
      {trailing ? (
        <span
          className={command ? "contents" : "flex shrink-0 items-center gap-1"}
        >
          {trailing}
        </span>
      ) : null}
    </div>
  );
}
