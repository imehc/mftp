import { cn } from "cn";
import * as React from "react";

function Input({
  className,
  type,
  variant = "default",
  autoComplete,
  autoCapitalize,
  autoCorrect,
  spellCheck,
  ...props
}: React.ComponentProps<"input"> & {
  /** quiet 变体弱化输入框外框，常态透明融合于画布，悬停或聚焦时才显露边界。 */
  variant?: "default" | "quiet";
}) {
  return (
    <input
      type={type}
      autoComplete={autoComplete ?? "off"}
      autoCapitalize={autoCapitalize ?? "off"}
      autoCorrect={autoCorrect ?? "off"}
      spellCheck={spellCheck ?? false}
      data-slot="input"
      data-variant={variant}
      className={cn(
        "file:text-foreground placeholder:text-muted-foreground/75 focus-visible:border-ring focus-visible:ring-ring/40 disabled:bg-input/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 h-8 w-full min-w-0 rounded-lg border px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 md:text-sm",
        variant === "quiet"
          ? "hover:bg-accent/70 focus-visible:bg-accent border-transparent bg-transparent"
          : "border-input dark:bg-input/25 bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
