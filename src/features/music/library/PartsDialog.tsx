import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowLeft, Check } from "lucide-react";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import {
  ActionListSheetContent,
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import { HairlineList, StateView } from "~/components/workbench";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { activateTrack } from "../player/playback";
import { partsQuery } from "../queries";
import { timestamp, trackKey } from "../session";
import { MusicError } from "../tracks/MusicNotice";
import { useMusicActions } from "../tracks/use-music-actions";

export default function PartsDialog({
  open,
  onOpenChange,
  track,
  displayTitle,
  onBack,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: MusicTrack;
  displayTitle: string;
  onBack?: () => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const parts = useQuery({
    ...partsQuery(track.videoId),
    enabled: open,
  });
  const currentKey = trackKey(track);

  async function selectPart(part: MusicTrack) {
    if (await actions.run(() => activateTrack(part))) {
      onOpenChange(false);
    }
  }

  const content = (
    <div className="flex flex-col gap-2">
      {parts.isLoading ? (
        <StateView
          kind="loading"
          className="py-8"
          title={<Trans>正在加载</Trans>}
        />
      ) : null}
      {parts.error ? (
        <MusicError
          error={parts.error}
          busy={parts.isFetching}
          retry={() => void parts.refetch()}
        />
      ) : null}
      {parts.data?.length === 1 ? (
        <p className="app-description px-3 md:px-1">
          <Trans comment="B站视频只有单个分集时的说明">
            该视频仅包含 1 个分集
          </Trans>
        </p>
      ) : null}
      {parts.data?.length ? (
        <HairlineList>
          {parts.data.map((part) => {
            const current = trackKey(part) === currentKey;
            return (
              <Button
                key={part.partId}
                type="button"
                density={desktop ? "auto" : "row"}
                variant="ghost"
                disabled={actions.busy}
                className={cn(
                  "relative w-full justify-between gap-3 rounded-none px-3 md:h-10",
                  current && "bg-accent/70 text-primary hover:bg-accent/70",
                )}
                onClick={() => void selectPart(part)}
              >
                {current ? (
                  <span
                    aria-hidden
                    className="bg-primary absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
                  />
                ) : null}
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="text-muted-foreground w-8 shrink-0 text-left font-mono text-xs tabular-nums">
                    P{part.page}
                  </span>
                  <span className="truncate text-sm">{part.title}</span>
                </span>
                <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
                  {timestamp(part.durationSeconds)}
                  {current ? (
                    <Check aria-hidden className="text-primary size-3.5" />
                  ) : null}
                </span>
              </Button>
            );
          })}
        </HairlineList>
      ) : null}
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!actions.busy) onOpenChange(value);
      }}
    >
      {desktop ? (
        <DialogLayoutContent
          placement="center"
          className="md:max-w-md"
          showCloseButton={false}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans comment="查看 B站视频的多 P 分集弹窗标题">查看分集</Trans>
            </DialogTitle>
            <DialogDescription className="truncate">
              {displayTitle}
            </DialogDescription>
          </DialogLayoutHeader>
          <DialogLayoutBody>{content}</DialogLayoutBody>
        </DialogLayoutContent>
      ) : (
        <ActionListSheetContent
          header={
            <div className="flex items-center gap-2">
              {onBack ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="-ml-2 shrink-0"
                  aria-label={t({ message: "返回" })}
                  onClick={onBack}
                >
                  <ArrowLeft />
                </Button>
              ) : null}
              <div className="min-w-0 flex-1">
                <DialogTitle>
                  <Trans comment="查看 B站视频的多 P 分集弹窗标题">
                    查看分集
                  </Trans>
                </DialogTitle>
                <DialogDescription className="truncate">
                  {displayTitle}
                </DialogDescription>
              </div>
            </div>
          }
        >
          {content}
        </ActionListSheetContent>
      )}
    </Dialog>
  );
}
