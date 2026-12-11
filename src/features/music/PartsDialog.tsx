import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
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
import { Spinner } from "~/components/ui/spinner";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { MusicError } from "./MusicNotice";
import { activateTrack } from "./playback";
import { partsQuery } from "./queries";
import { timestamp, trackKey } from "./session";
import { useMusicActions } from "./use-music-actions";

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
    <>
      {parts.isLoading ? (
        <div role="status" className="flex justify-center py-6">
          <Spinner />
          <span className="sr-only">
            <Trans>正在加载</Trans>
          </span>
        </div>
      ) : null}
      {parts.error ? (
        <MusicError
          error={parts.error}
          busy={parts.isFetching}
          retry={() => void parts.refetch()}
        />
      ) : null}
      {parts.data?.length ? (
        <div className={desktop ? "flex flex-col gap-1" : "flex flex-col"}>
          {parts.data.length === 1 ? (
            <p className="app-description px-4 pb-2 md:px-2">
              <Trans comment="B站视频只有单个分集时的说明">
                该视频仅包含 1 个分集
              </Trans>
            </p>
          ) : null}
          {parts.data.map((part) => {
            const current = trackKey(part) === currentKey;
            return (
              <Button
                key={part.partId}
                type="button"
                density={desktop ? "auto" : "row"}
                variant={current ? "secondary" : "ghost"}
                disabled={actions.busy}
                className="justify-between gap-3"
                onClick={() => void selectPart(part)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    P{part.page}
                  </span>
                  <span className="truncate">{part.title}</span>
                </span>
                <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs tabular-nums">
                  {timestamp(part.durationSeconds)}
                  {current ? <Check aria-hidden className="size-3.5" /> : null}
                </span>
              </Button>
            );
          })}
        </div>
      ) : null}
    </>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!actions.busy) onOpenChange(value);
      }}
    >
      {desktop ? (
        <DialogLayoutContent placement="center" showCloseButton={false}>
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
