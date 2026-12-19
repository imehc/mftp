import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, ListMusic, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { MusicTrack } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "~/components/ui/dialog";
import {
  ActionListSheetContent,
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import PromptDialog from "~/components/ui/prompt-dialog";
import { HairlineList, StateView } from "~/components/workbench";
import { musicLibraryUpdate } from "~/lib/ipc";
import {
  invalidateData,
  queryClient,
  queryScopeGuard,
} from "~/lib/query-client";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { libraryQuery } from "../queries";
import { trackKey } from "../session";
import { MusicError } from "../tracks/MusicNotice";
import { useMusicActions } from "../tracks/use-music-actions";

export default function PlaylistPickerDialog({
  open,
  onOpenChange,
  tracks,
  subtitle,
  onDone,
  onBack,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tracks: MusicTrack[];
  subtitle?: string;
  onDone?: () => void;
  onBack?: () => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const actions = useMusicActions();
  const [creating, setCreating] = useState(false);
  const library = useQuery({ ...libraryQuery(), enabled: open });
  const playlists = library.data?.playlists ?? [];
  const targetKeys = new Set(tracks.map(trackKey));
  const count = tracks.length;

  async function addToPlaylist(id: string) {
    if (!tracks.length) return;
    const ok = await actions.run(() =>
      actions.update(
        tracks.length === 1
          ? { type: "addToPlaylist", id, track: tracks[0] }
          : { type: "addManyToPlaylist", id, tracks },
      ),
    );
    if (ok) {
      toast.success(
        tracks.length === 1
          ? t({
              message: "已添加到歌单",
              comment: "单首歌曲添加到歌单成功的短暂提示",
            })
          : t({
              message: `已将 ${count} 首歌曲添加到歌单`,
              comment: "批量歌曲添加到歌单成功的短暂提示",
            }),
      );
      onOpenChange(false);
      onDone?.();
    }
  }

  async function createAndAdd(name: string) {
    const valid = queryScopeGuard(queryClient, "music");
    const ok = await actions.run(async () => {
      const updated = await musicLibraryUpdate({
        type: "createPlaylist",
        name,
      });
      const created = updated.playlists.at(-1);
      if (created && tracks.length) {
        await musicLibraryUpdate(
          tracks.length === 1
            ? { type: "addToPlaylist", id: created.id, track: tracks[0] }
            : { type: "addManyToPlaylist", id: created.id, tracks },
        );
      }
      if (valid()) void invalidateData(["music"]);
    });
    if (ok) {
      setCreating(false);
      toast.success(
        tracks.length > 1
          ? t({
              message: `已新建歌单并添加 ${count} 首歌曲`,
              comment: "在歌单选择器内新建歌单并批量添加成功提示",
            })
          : t({
              message: "已新建歌单并添加歌曲",
              comment: "在歌单选择器内新建歌单并添加单首歌曲成功提示",
            }),
      );
      onOpenChange(false);
      onDone?.();
    }
  }

  const descriptionText =
    subtitle ??
    (count > 1
      ? t({
          message: `已选 ${count} 首歌曲`,
          comment: "添加到歌单弹窗中显示的已选歌曲数",
        })
      : undefined);

  const listBody = (
    <>
      {library.isLoading ? (
        <StateView
          kind="loading"
          className="py-8"
          title={<Trans>加载中…</Trans>}
        />
      ) : null}
      {library.error ? (
        <MusicError
          error={library.error}
          busy={library.isFetching}
          retry={() => void library.refetch()}
        />
      ) : null}
      {playlists.length ? (
        <HairlineList>
          {playlists.map((playlist) => {
            const existing = new Set(playlist.tracks.map(trackKey));
            const allAdded =
              targetKeys.size > 0 &&
              [...targetKeys].every((key) => existing.has(key));
            const playlistCount = playlist.tracks.length;
            return (
              <Button
                key={playlist.id}
                type="button"
                density={desktop ? "auto" : "row"}
                variant="ghost"
                disabled={actions.busy || allAdded}
                className="w-full justify-between gap-3 rounded-none px-3 md:h-10"
                onClick={() => void addToPlaylist(playlist.id)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ListMusic
                    aria-hidden
                    className="text-muted-foreground size-4 shrink-0"
                  />
                  <span className="truncate text-sm">{playlist.name}</span>
                </span>
                <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums">
                  {allAdded ? (
                    <>
                      <Check aria-hidden className="text-primary size-3.5" />
                      <span className="text-primary font-sans">
                        <Trans comment="该歌单已包含所选全部歌曲">
                          已在歌单
                        </Trans>
                      </span>
                    </>
                  ) : (
                    <Trans comment="歌单内歌曲数">{playlistCount} 首</Trans>
                  )}
                </span>
              </Button>
            );
          })}
        </HairlineList>
      ) : !library.isLoading && !library.error ? (
        <StateView
          kind="empty"
          className="py-8"
          icon={<ListMusic className="size-4" />}
          title={
            <Trans comment="添加到歌单时还没有任何自建歌单">还没有歌单</Trans>
          }
          description={<Trans>新建一个歌单后，即可保存喜欢的歌曲</Trans>}
          action={
            <Button
              variant="soft"
              size="sm"
              disabled={actions.busy}
              onClick={() => setCreating(true)}
            >
              <Plus data-icon="inline-start" />
              <Trans>新建歌单</Trans>
            </Button>
          }
        />
      ) : null}
    </>
  );

  return (
    <>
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
                <Trans>添加到歌单</Trans>
              </DialogTitle>
              {descriptionText ? (
                <DialogDescription className="truncate">
                  {descriptionText}
                </DialogDescription>
              ) : null}
            </DialogLayoutHeader>
            <DialogLayoutBody>{listBody}</DialogLayoutBody>
            {playlists.length ? (
              <DialogLayoutFooter className="sm:justify-start">
                <Button
                  variant="soft"
                  size="sm"
                  disabled={actions.busy}
                  onClick={() => setCreating(true)}
                >
                  <Plus data-icon="inline-start" />
                  <Trans>新建歌单</Trans>
                </Button>
              </DialogLayoutFooter>
            ) : null}
          </DialogLayoutContent>
        ) : (
          <ActionListSheetContent
            aria-describedby={descriptionText ? undefined : undefined}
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
                    <Trans>添加到歌单</Trans>
                  </DialogTitle>
                  {descriptionText ? (
                    <DialogDescription className="truncate">
                      {descriptionText}
                    </DialogDescription>
                  ) : null}
                </div>
                {playlists.length ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={actions.busy}
                    aria-label={t({ message: "新建歌单" })}
                    onClick={() => setCreating(true)}
                  >
                    <Plus />
                  </Button>
                ) : null}
              </div>
            }
          >
            {listBody}
          </ActionListSheetContent>
        )}
      </Dialog>
      <PromptDialog
        busy={actions.busy}
        open={creating}
        title={t({ message: "新建歌单" })}
        onOpenChange={setCreating}
        validate={(value) =>
          value.length > 80 ? t({ message: "歌单名称最多 80 个字符" }) : null
        }
        onConfirm={(value) => void createAndAdd(value)}
      />
    </>
  );
}
