import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import type { ReactNode } from "react";

import { Field, FieldLabel } from "~/components/ui/field";
import { Slider } from "~/components/ui/slider";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { useMediaLiquid } from "~/features/media-compress/media-liquid";

import { MediaPresets } from "./MediaPresets";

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
  const liquid = useMediaLiquid();
  const active = useLiquidPageActive();
  return (
    <Field className={cn("min-w-0", className)}>
      <div
        data-media-range=""
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <FieldLabel>
          <Trans>压缩程度</Trans>
        </FieldLabel>
        <div className="flex flex-wrap items-center gap-1.5">
          {presets && !disabled ? (
            <MediaPresets
              presets={presets}
              value={value}
              onChange={onChange}
              ariaLabel={ariaLabel}
            />
          ) : null}
          <span className="text-foreground min-w-8 text-right font-mono text-xs font-medium tabular-nums">
            {value}%
          </span>
        </div>
      </div>
      <Slider
        materialVariant={liquid && active ? "glass" : undefined}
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
