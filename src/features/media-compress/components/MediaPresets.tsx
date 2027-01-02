import { cn } from "cn";
import type { ReactNode } from "react";

import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { useMediaLiquid } from "../media-liquid";

/** 预设只写回滑块值，自定义数值时允许所有预设均未选中。 */
export function MediaPresets({
  presets,
  value,
  onChange,
  ariaLabel,
  disabled,
  numeric,
}: {
  presets: readonly { label: ReactNode; value: number }[];
  value: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  disabled?: boolean;
  numeric?: boolean;
}) {
  const liquid = useMediaLiquid();
  if (liquid)
    return (
      <ToggleGroup
        type="single"
        variant="segmented"
        materialSize="sm"
        aria-label={ariaLabel}
        disabled={disabled}
        value={String(value)}
        onValueChange={(next) => {
          if (next) onChange(Number(next));
        }}
      >
        {presets.map((preset) => (
          <ToggleGroupItem
            key={preset.value}
            value={String(preset.value)}
            className={numeric ? "tabular-nums" : undefined}
          >
            {preset.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );

  return (
    <div className="flex flex-wrap items-center gap-1 md:gap-0.5">
      {presets.map((preset) => (
        <button
          key={preset.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(preset.value)}
          className={cn(
            "min-h-8 cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:rounded md:px-1.5 md:py-0.5 md:text-[11px]",
            numeric && "font-mono tabular-nums",
            value === preset.value
              ? "bg-accent-soft text-primary font-medium"
              : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}
