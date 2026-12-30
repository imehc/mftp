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
      data-settings-row=""
      data-invalid={error || undefined}
      className={cn(
        "min-h-12 gap-3 px-3.5 py-2.5 has-[>[data-slot=field-content]]:items-center",
        // 双侧栏与显示倍率可能让桌面详情区比手机更窄，沿用窄屏行间距。
        !compact &&
          "max-md:flex-col max-md:items-stretch max-md:gap-2.5 max-md:py-3 @max-xs/settings:flex-col @max-xs/settings:items-stretch @max-xs/settings:gap-2.5 @max-xs/settings:py-3",
      )}
    >
      {compact ? (
        <>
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
          <div className="shrink-0">{children}</div>
        </>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Icon
              aria-hidden
              className="text-muted-foreground size-4 shrink-0"
            />
            <FieldContent className="min-w-16">
              <FieldLabel
                htmlFor={id}
                className="max-w-full text-sm font-medium wrap-break-word"
              >
                {title}
              </FieldLabel>
              {description ? (
                error ? (
                  <FieldError id={`${id}-description`}>
                    {description}
                  </FieldError>
                ) : (
                  <FieldDescription id={`${id}-description`}>
                    {description}
                  </FieldDescription>
                )
              ) : null}
            </FieldContent>
          </div>
          <div className="flex min-w-0 shrink md:basis-[58%] md:justify-end md:@max-xs/settings:basis-auto md:@max-xs/settings:justify-start md:@max-xs/settings:[&>button]:w-full">
            {children}
          </div>
        </>
      )}
    </Field>
  );
}
