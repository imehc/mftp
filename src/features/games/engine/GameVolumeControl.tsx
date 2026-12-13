import { useLingui } from "@lingui/react/macro";
import { Volume2, VolumeX } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Slider } from "~/components/ui/slider";
import { useSettingsStore } from "~/store/settings";

/** 游戏音量控制：在菜单中直接内嵌滑块条，消除二级嵌套弹窗；顶栏独立态保持下拉。 */
export function GameVolumeControl({
  presentation = "icon",
}: {
  presentation?: "icon" | "menu";
}) {
  const { t } = useLingui();
  const volume = useSettingsStore((state) => state.gamesVolume);
  const setVolume = useSettingsStore((state) => state.setGamesVolume);
  const label = t`游戏音量`;
  const percent = Math.round(volume * 100);

  const sliderRow = (
    <div className="flex w-full min-w-0 items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground hover:text-foreground shrink-0"
        aria-label={t({
          message: "静音",
          comment: "游戏音量的静音切换按钮",
        })}
        aria-pressed={volume === 0}
        onClick={() => setVolume(volume > 0 ? 0 : 0.7)}
      >
        {volume > 0 ? <Volume2 /> : <VolumeX />}
      </Button>
      <Slider
        value={[percent]}
        min={0}
        max={100}
        step={5}
        aria-label={label}
        onValueChange={(values: number[]) => setVolume(values[0] / 100)}
      />
      <span className="text-muted-foreground w-8 shrink-0 text-right text-xs tabular-nums">
        {percent}
      </span>
    </div>
  );

  if (presentation === "menu") {
    return (
      <div
        data-slot="game-volume-inline"
        className="flex min-w-52 items-center px-3 py-1.5 md:px-1.5"
      >
        {sliderRow}
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label}>
          {volume > 0 ? <Volume2 /> : <VolumeX />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="ui-density-adaptive w-64 max-w-[calc(100vw-2rem)] p-3"
      >
        {sliderRow}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
