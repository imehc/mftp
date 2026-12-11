import { cn } from "cn";
import * as React from "react";

function Textarea({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"textarea"> & {
  variant?: "default" | "quiet";
}) {
  return (
    <textarea
      data-slot="textarea"
      data-variant={variant}
      className={cn(
        "placeholder:text-muted-foreground/75 focus-visible:border-ring focus-visible:ring-ring/40 disabled:bg-input/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 flex field-sizing-content min-h-16 w-full rounded-lg border px-2.5 py-2 text-base transition-colors outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 md:text-sm",
        variant === "quiet"
          ? "hover:bg-accent/50 focus-visible:bg-accent/70 border-transparent bg-transparent"
          : "border-input dark:bg-input/25 bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
