import { cn } from "cn";
import type { ComponentType, ReactNode } from "react";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/components/ui/field";

/** 统一设置配置行：轻盈线性图标 + 紧凑 48px 基准行高 + 右侧对齐控件。 */
export default function SettingsControl({
  icon: Icon,
  title,
  description,
  id,
  children,
  compact = false,
  error = false,
}: {
  icon: ComponentType<{ className?: string }>;
  title: ReactNode;
  description?: ReactNode;
  id: string;
  children: ReactNode;
  compact?: boolean;
  error?: boolean;
}) {
  return (
    <Field
      orientation="horizontal"
      data-invalid={error || undefined}
      className={cn(
        "min-h-12 gap-3 px-3.5 py-2.5 has-[>[data-slot=field-content]]:items-center",
      )}
    >
      <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <FieldContent className="min-w-16">
        <FieldLabel
          htmlFor={id}
          className="max-w-full text-sm font-medium wrap-break-word"
        >
          {title}
        </FieldLabel>
        {description ? (
          error ? (
            <FieldError id={`${id}-description`}>{description}</FieldError>
          ) : (
            <FieldDescription id={`${id}-description`}>
              {description}
            </FieldDescription>
          )
        ) : null}
      </FieldContent>
      <div
        className={
          compact ? "shrink-0" : "flex min-w-0 shrink basis-[58%] justify-end"
        }
      >
        {children}
      </div>
    </Field>
  );
}
