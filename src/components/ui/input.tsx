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
        "file:text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary/60 focus-visible:bg-background focus-visible:ring-primary/15 disabled:bg-muted/40 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 ui-touch:h-11 ui-touch:px-3 h-8 w-full min-w-0 rounded-lg border px-2.5 py-1 text-base transition-[background-color,border-color,box-shadow] outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 md:text-sm",
        variant === "quiet"
          ? "hover:border-border/80 hover:bg-muted/40 border-transparent bg-transparent"
          : "border-border/80 bg-muted/40 hover:border-border hover:bg-muted/55",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
