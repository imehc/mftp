import { useLingui } from "@lingui/react/macro";
import { ListMusic } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "~/components/ui/sheet";

import QueuePanel from "./QueuePanel";

export default function QueueSheet() {
  const { t } = useLingui();
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t({ message: "播放队列", comment: "打开底部歌曲队列" })}
        >
          <ListMusic />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        className="ui-density-adaptive max-h-[min(80dvh,40rem)] min-h-[min(8rem,80dvh)] gap-0 overflow-hidden rounded-t-xl py-0"
      >
        <QueuePanel inSheet />
      </SheetContent>
    </Sheet>
  );
}
