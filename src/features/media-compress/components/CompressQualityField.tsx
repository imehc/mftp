import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import type { ReactNode } from "react";

import { Field, FieldLabel } from "~/components/ui/field";
import { Slider } from "~/components/ui/slider";

interface QualityPreset {
  label: ReactNode;
  value: number;
}

interface CompressQualityFieldProps {
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (value: number) => void;
  /** 可选快捷质量预设微胶囊。 */
  presets?: readonly QualityPreset[];
  /** 设置后替换右端“高质量”标签。 */
  rightHint?: ReactNode;
  className?: string;
}

export function CompressQualityField({
  value,
  min,
  max,
  step,
  disabled,
  ariaLabel,
  onChange,
  presets,
  rightHint,
  className,
}: CompressQualityFieldProps) {
  return (
    <Field className={cn("min-w-0", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldLabel>
          <Trans>压缩程度</Trans>
        </FieldLabel>
        <div className="flex flex-wrap items-center gap-1.5">
          {presets && !disabled ? (
            <div className="flex flex-wrap items-center gap-1 md:gap-0.5">
              {presets.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onChange(preset.value)}
                  className={cn(
                    "min-h-8 cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors [-webkit-tap-highlight-color:transparent] md:min-h-0 md:rounded md:px-1.5 md:py-0.5 md:text-[11px]",
                    value === preset.value
                      ? "bg-accent-soft text-primary font-medium"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          ) : null}
          <span className="text-foreground min-w-8 text-right font-mono text-xs font-medium tabular-nums">
            {value}%
          </span>
        </div>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(values) => {
          const next = values[0];
          if (typeof next === "number") onChange(next);
        }}
        disabled={disabled}
        aria-label={ariaLabel}
        className="mt-1"
      />
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
        <span className="shrink-0">
          <Trans>更小</Trans>
        </span>
        {rightHint ?? (
          <span>
            <Trans>高质量</Trans>
          </span>
        )}
      </div>
    </Field>
  );
}
