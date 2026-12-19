import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ style, ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      theme={
        (resolvedTheme === "dark" ? "dark" : "light") as ToasterProps["theme"]
      }
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="text-success size-4 shrink-0" />,
        info: <InfoIcon className="text-primary size-4 shrink-0" />,
        warning: <TriangleAlertIcon className="text-warning size-4 shrink-0" />,
        error: <OctagonXIcon className="text-destructive size-4 shrink-0" />,
        loading: (
          <Loader2Icon className="text-muted-foreground size-4 shrink-0 motion-safe:animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          // 调用方可以覆盖宽度与圆角，让 toast 与相邻浮层（如传输坞）对齐。
          ...style,
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "cn-toast !border-border/80 !shadow-lg !text-[13px] !leading-snug",
          description: "!text-muted-foreground !text-xs",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
