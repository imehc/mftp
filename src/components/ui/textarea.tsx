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
        "placeholder:text-muted-foreground/70 focus-visible:border-primary/60 focus-visible:bg-background focus-visible:ring-primary/15 disabled:bg-muted/40 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 flex field-sizing-content min-h-16 w-full rounded-lg border px-2.5 py-2 text-base transition-[background-color,border-color,box-shadow] outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-2 md:text-sm",
        variant === "quiet"
          ? "hover:border-border/80 hover:bg-muted/35 border-transparent bg-transparent"
          : "border-border/80 bg-muted/40 hover:border-border hover:bg-muted/55",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
