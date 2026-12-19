import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Loader2Icon } from "lucide-react";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  const { t } = useLingui();
  return (
    <Loader2Icon
      data-slot="spinner"
      role="status"
      aria-label={t`加载中`}
      className={cn("size-4 motion-safe:animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
