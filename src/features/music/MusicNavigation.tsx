import { Trans, useLingui } from "@lingui/react/macro";
import { Clock3, Compass, Heart, Library, ListMusic, Plus } from "lucide-react";
import { useState } from "react";

import type { MusicPlaylist } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import PromptDialog from "~/components/ui/prompt-dialog";

import { useMusicActions } from "./use-music-actions";

export default function MusicNavigation({
  active,
  playlists,
  select,
  mobile = false,
}: {
  mobile?: boolean;
  active: string;
  playlists: MusicPlaylist[];
  select: (id: string) => void;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [create, setCreate] = useState(false);
  const actions = useMusicActions();

  function choose(id: string) {
    select(id);
    setOpen(false);
  }

  const items = (
    <>
      <Button
        variant={active === "discover" ? "secondary" : "ghost"}
        className="justify-start"
        onClick={() => choose("discover")}
      >
        <Compass data-icon="inline-start" />
        <Trans>发现音乐</Trans>
      </Button>
      <div className="flex flex-col gap-1 pt-4">
        <span className="text-muted-foreground px-3 pb-1 text-xs">
          <Trans>我的音乐</Trans>
        </span>
        <Button
          variant={active === "favorites" ? "secondary" : "ghost"}
          className="justify-start"
          onClick={() => choose("favorites")}
        >
          <Heart data-icon="inline-start" />
          <Trans>我喜欢的</Trans>
        </Button>
        <Button
          variant={active === "recent" ? "secondary" : "ghost"}
          className="justify-start"
          onClick={() => choose("recent")}
        >
          <Clock3 data-icon="inline-start" />
          <Trans>最近播放</Trans>
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pt-4">
        <span className="text-muted-foreground text-xs">
          <Trans>我的歌单</Trans>
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={actions.busy}
          aria-label={t({ message: "新建歌单", comment: "创建音乐歌单" })}
          onClick={() => {
            setOpen(false);
            setCreate(true);
          }}
        >
          <Plus />
        </Button>
      </div>
      {playlists.map((playlist) => (
        <Button
          key={playlist.id}
          variant={active === playlist.id ? "secondary" : "ghost"}
          className="justify-start"
          onClick={() => choose(playlist.id)}
        >
          <ListMusic data-icon="inline-start" />
          <span className="truncate">{playlist.name}</span>
        </Button>
      ))}
    </>
  );

  return (
    <>
      {!mobile ? (
        <aside
          className="hidden w-44 shrink-0 flex-col gap-1 overflow-y-auto border-r pr-3 lg:flex"
          aria-label={t({
            message: "音乐导航",
            comment: "音乐发现、收藏与歌单导航",
          })}
        >
          {items}
        </aside>
      ) : null}
      {mobile ? (
        <Button
          variant="outline"
          className="shrink-0 lg:hidden"
          onClick={() => setOpen(true)}
        >
          <Library data-icon="inline-start" />
          <span className="hidden sm:inline">
            <Trans>我的音乐</Trans>
          </span>
          <span className="sr-only sm:hidden">
            <Trans>我的音乐</Trans>
          </span>
        </Button>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogLayoutContent
          placement="responsive-sheet"
          showCloseButton={false}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>我的音乐</Trans>
            </DialogTitle>
          </DialogLayoutHeader>
          <DialogLayoutBody className="flex flex-col gap-1">
            {items}
          </DialogLayoutBody>
        </DialogLayoutContent>
      </Dialog>
      <PromptDialog
        busy={actions.busy}
        open={create}
        title={t({ message: "新建歌单" })}
        onOpenChange={setCreate}
        validate={(value) =>
          value.length > 80 ? t({ message: "歌单名称最多 80 个字符" }) : null
        }
        onConfirm={(value) => {
          void actions
            .run(() => actions.update({ type: "createPlaylist", name: value }))
            .then((ok) => {
              if (ok) setCreate(false);
            });
        }}
      />
    </>
  );
}
