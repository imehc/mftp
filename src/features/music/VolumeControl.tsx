import { useLingui } from "@lingui/react/macro";
import { Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Slider } from "~/components/ui/slider";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { controlMusic, useMusicSession } from "./session";
import { useMusicActions } from "./use-music-actions";

export default function VolumeControl() {
  const { t } = useLingui();
  const volume = useMusicSession((store) => store.snapshot.volume ?? 1);
  const [draft, setDraft] = useState<number | null>(null);
  const previous = useRef(0.8);
  const actions = useMusicActions();
  const desktop = useDesktopLayout();
  const value = draft ?? volume;

  function change(next: number) {
    if (volume > 0) previous.current = volume;
    void actions
      .run(() => controlMusic({ type: "volume", value: next }))
      .finally(() => setDraft(null));
  }

  const slider = (
    <Slider
      orientation={desktop ? "horizontal" : "vertical"}
      className={
        desktop
          ? "min-w-0 flex-1"
          : "data-vertical:h-[min(8rem,var(--radix-popover-content-available-height))] data-vertical:min-h-0 data-vertical:w-full"
      }
      aria-label={t({ message: "音量" })}
      min={0}
      max={1}
      step={0.01}
      value={[value]}
      disabled={actions.busy}
      onValueChange={([next = 0]) => setDraft(next)}
      onValueCommit={([next = 0]) => change(next)}
    />
  );

  if (desktop)
    return (
      <div className="flex w-full max-w-28 min-w-0 items-center gap-1 justify-self-end">
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={actions.busy}
          aria-label={
            volume === 0
              ? t({ message: "取消静音", comment: "恢复音乐音量" })
              : t({ message: "静音", comment: "将音乐音量设为零" })
          }
          onClick={() => change(volume === 0 ? previous.current : 0)}
        >
          {value === 0 ? <VolumeX /> : <Volume2 />}
        </Button>
        {slider}
      </div>
    );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t({ message: "音量", comment: "打开音乐音量控制" })}
        >
          {value === 0 ? <VolumeX /> : <Volume2 />}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        className="ui-density-adaptive w-(--radix-popover-trigger-width) gap-0 bg-transparent p-0 shadow-none ring-0"
        aria-label={t({ message: "音量" })}
      >
        {slider}
      </PopoverContent>
    </Popover>
  );
}
