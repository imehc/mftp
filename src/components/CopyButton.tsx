import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Check, Copy } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { copyPlainText } from "~/lib/clipboard";

type CopyButtonProps = Omit<
  ComponentProps<typeof Button>,
  "children" | "onClick"
> & {
  value: string;
  label?: string;
  writeText?: (value: string) => Promise<void>;
  showLabel?: boolean;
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
  onError,
  title,
  className,
  ...props
}: CopyButtonProps) {
  const { t } = useLingui();
  const { copied, copy } = useCopyFeedback({ writeText, onError });

  const defaultLabel = t`复制`;
  const defaultCopiedLabel = t`已复制`;
  const currentTitle = copied
    ? defaultCopiedLabel
    : (label ?? title ?? defaultLabel);

  return (
    <Button
      {...props}
      className={cn(className, copied && "text-success")}
      title={currentTitle}
      aria-label={currentTitle}
      onClick={() => void copy(value)}
    >
      {copied ? (
        <Check data-icon="inline-start" />
      ) : (
        <Copy data-icon="inline-start" />
      )}
      {showLabel ? currentTitle : null}
    </Button>
  );
}
