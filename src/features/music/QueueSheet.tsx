import { useLingui } from "@lingui/react/macro";
import { ListMusic } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "~/components/ui/sheet";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import QueuePanel from "./QueuePanel";

export default function QueueSheet() {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t({ message: "播放队列", comment: "打开播放队列" })}
        >
          <ListMusic />
        </Button>
      </SheetTrigger>
      <SheetContent
        side={desktop ? "right" : "bottom"}
        showCloseButton={false}
        aria-describedby={undefined}
        className={
          desktop
            ? "h-full w-96 max-w-[calc(100vw-2rem)] gap-0 overflow-hidden py-0"
            : "max-h-[min(80dvh,40rem)] min-h-[min(8rem,80dvh)] gap-0 overflow-hidden rounded-t-xl py-0"
        }
      >
        <QueuePanel inSheet />
      </SheetContent>
    </Sheet>
  );
}
