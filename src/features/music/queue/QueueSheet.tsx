import { useLingui } from "@lingui/react/macro";
import { ListMusic } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "~/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import QueuePanel from "./QueuePanel";

export default function QueueSheet({
  size = "icon-sm",
}: {
  size?: "icon-xs" | "icon-sm";
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const side = desktop ? "right" : "bottom";
  const label = t({ message: "播放队列", comment: "打开播放队列" });

  return (
    <Sheet>
      <Tooltip>
        <TooltipTrigger asChild>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={size}
              aria-label={label}
            >
              <ListMusic aria-hidden />
            </Button>
          </SheetTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <SheetContent
        side={side}
        showCloseButton={false}
        showGrabber={false}
        aria-describedby={undefined}
        className={
          desktop
            ? "bg-background h-full w-96 max-w-[calc(100vw-2rem)] gap-0 overflow-hidden py-0"
            : "bg-background max-h-[min(80dvh,40rem)] min-h-[min(12rem,80dvh)] gap-0 overflow-hidden rounded-t-2xl py-0"
        }
      >
        <QueuePanel inSheet sheetSide={side} />
      </SheetContent>
    </Sheet>
  );
}
