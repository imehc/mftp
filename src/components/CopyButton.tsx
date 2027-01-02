import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Check, Copy } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { copyPlainText } from "~/lib/clipboard";

type CopyButtonProps = Omit<
  ComponentProps<typeof Button>,
  "children" | "onClick"
> & {
  value: string;
  label?: string;
  writeText?: (value: string) => Promise<void>;
  showLabel?: boolean;
  labelClassName?: string;
  /** 复制反馈保留可见标签，仅更新图标与无障碍说明，避免工具栏占位变化。 */
  preserveLabel?: boolean;
  onError?: (error: unknown) => void;
};

export function useCopyFeedback({
  writeText,
  onError,
  timeoutMs = 1600,
}: {
  writeText?: (value: string) => Promise<void>;
  onError?: (error: unknown) => void;
  timeoutMs?: number;
} = {}) {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  async function copy(value: string) {
    if (!value) return;
    try {
      if (writeText) await writeText(value);
      else await copyPlainText(value);
      setCopied(true);
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setCopied(false), timeoutMs);
    } catch (error) {
      onError?.(error);
    }
  }

  return { copied, copy };
}

export function CopyButton({
  value,
  label,
  writeText,
  showLabel = false,
  labelClassName,
  preserveLabel = false,
  onError,
  title,
  className,
  ...props
}: CopyButtonProps) {
  const { t } = useLingui();
  const liquid = useLiquidPageActive();
  const { copied, copy } = useCopyFeedback({ writeText, onError });

  const defaultLabel = t`复制`;
  const defaultCopiedLabel = t`已复制`;
  const currentTitle = copied
    ? defaultCopiedLabel
    : (label ?? title ?? defaultLabel);
  const text = preserveLabel ? (label ?? title ?? defaultLabel) : currentTitle;

  return (
    <Button
      {...props}
      className={cn(className, copied && "text-success")}
      title={liquid ? undefined : currentTitle}
      aria-label={currentTitle}
      onClick={() => void copy(value)}
    >
      <span
        data-icon="inline-start"
        data-copy-icon=""
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center",
          props.size === "xs" || props.size === "icon-xs"
            ? "size-(--ui-icon-size-xs)"
            : props.size === "sm"
              ? "size-(--ui-icon-size-sm)"
              : "size-(--ui-icon-size)",
        )}
      >
        <Copy
          aria-hidden
          className={cn(
            "absolute transition-[opacity,transform] duration-150 ease-(--ease-ui-out) motion-reduce:transform-none motion-reduce:transition-none",
            copied ? "scale-75 opacity-0" : "scale-100 opacity-100",
          )}
        />
        <Check
          aria-hidden
          className={cn(
            "absolute transition-[opacity,transform] duration-150 ease-(--ease-ui-out) motion-reduce:transform-none motion-reduce:transition-none",
            copied ? "scale-100 opacity-100" : "scale-75 opacity-0",
          )}
        />
      </span>
      {showLabel &&
        (labelClassName ? (
          <span className={labelClassName}>{text}</span>
        ) : (
          text
        ))}
    </Button>
  );
}
