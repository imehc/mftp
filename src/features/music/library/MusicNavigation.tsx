import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Clock3,
  Compass,
  Download,
  Heart,
  ListMusic,
  Plus,
} from "lucide-react";
import { m } from "motion/react";
import { useState } from "react";

import type { MusicPlaylist } from "~/bindings";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import { ActionListSheetContent } from "~/components/ui/dialog-layout";
import PromptDialog from "~/components/ui/prompt-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { INDICATOR_SPRING } from "~/lib/motion";

import { useMusicActions } from "../tracks/use-music-actions";

export interface MusicNavCounts {
  favorites: number;
  recent: number;
  downloads: number;
  activeDownloads: number;
}

export default function MusicNavigation({
  active,
  playlists,
  counts,
  mobileOpen,
  onMobileOpenChange,
  select,
}: {
  active: string;
  playlists: MusicPlaylist[];
  counts: MusicNavCounts;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  select: (id: string) => void;
}) {
  const { t } = useLingui();
  const [create, setCreate] = useState(false);
  const actions = useMusicActions();

  function choose(id: string) {
    select(id);
    onMobileOpenChange(false);
  }

  function renderNavRow({
    id,
    label,
    icon: Icon,
    count,
    badge,
    mobile,
  }: {
    id: string;
    label: React.ReactNode;
    icon: typeof Compass;
    count?: number;
    badge?: number;
    mobile: boolean;
  }) {
    const isActive = active === id;
    return (
      <Button
        key={id}
        type="button"
        density={mobile ? "row" : "auto"}
        variant="ghost"
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "relative w-full justify-between gap-2 px-2.5 text-xs",
          isActive
            ? "bg-accent/80 text-foreground hover:bg-accent/80 font-medium"
            : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
        )}
        onClick={() => choose(id)}
      >
        {isActive && !mobile ? (
          <m.span
            layoutId="music-nav-active-bar"
            transition={INDICATOR_SPRING}
            aria-hidden
            className="bg-primary pointer-events-none absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full"
          />
        ) : null}
        <span className="flex min-w-0 items-center gap-2">
          <Icon
            aria-hidden
            className={cn(
              "size-4 shrink-0",
              isActive ? "text-primary" : "opacity-80",
            )}
          />
          <span className="truncate">{label}</span>
        </span>
        {badge && badge > 0 ? (
          <span className="bg-accent-soft text-primary inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium tabular-nums">
            <span
              aria-hidden
              className="bg-primary size-1.5 rounded-full motion-safe:animate-pulse"
            />
            {badge}
          </span>
        ) : count !== undefined && count > 0 ? (
          <span className="text-muted-foreground/80 shrink-0 font-mono text-[11px] tabular-nums">
            {count}
          </span>
        ) : null}
      </Button>
    );
  }

  function renderGroups(mobile: boolean) {
    return (
      <div className={cn("flex flex-col", mobile ? "gap-1" : "gap-3 p-2")}>
        <div className="flex flex-col gap-0.5">
          {renderNavRow({
            id: "discover",
            label: <Trans>发现音乐</Trans>,
            icon: Compass,
            mobile,
          })}
        </div>

        <div className="border-border/60 flex flex-col gap-0.5 border-t pt-2.5">
          <span className="text-muted-foreground/85 px-4 pb-1 text-[11px] font-medium md:px-2.5">
            <Trans>我的音乐</Trans>
          </span>
          {renderNavRow({
            id: "favorites",
            label: <Trans>我喜欢的</Trans>,
            icon: Heart,
            count: counts.favorites,
            mobile,
          })}
          {renderNavRow({
            id: "recent",
            label: <Trans>最近播放</Trans>,
            icon: Clock3,
            count: counts.recent,
            mobile,
          })}
          {renderNavRow({
            id: "downloads",
            label: <Trans>已下载</Trans>,
            icon: Download,
            count: counts.downloads,
            badge: counts.activeDownloads,
            mobile,
          })}
        </div>

        <div className="border-border/60 flex flex-col gap-0.5 border-t pt-2.5">
          <div className="flex items-center justify-between gap-2 px-4 pb-1 md:px-2.5">
            <span className="text-muted-foreground/85 text-[11px] font-medium">
              <Trans>我的歌单</Trans>
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={actions.busy}
                  aria-label={t({
                    message: "新建歌单",
                    comment: "创建音乐歌单",
                  })}
                  onClick={() => {
                    onMobileOpenChange(false);
                    setCreate(true);
                  }}
                >
                  <Plus aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <Trans>新建歌单</Trans>
              </TooltipContent>
            </Tooltip>
          </div>
          {playlists.map((playlist) =>
            renderNavRow({
              id: playlist.id,
              label: playlist.name,
              icon: ListMusic,
              count: playlist.tracks.length,
              mobile,
            }),
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <aside
        className="workbench-pane border-border/80 bg-canvas/50 app-scroll-safe-end hidden w-52 shrink-0 flex-col overflow-y-auto border-r md:flex lg:w-56"
        aria-label={t({
          message: "音乐导航",
          comment: "音乐发现、收藏与歌单导航",
        })}
      >
        {renderGroups(false)}
      </aside>

      <Dialog open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <ActionListSheetContent
          aria-describedby={undefined}
          header={
            <DialogTitle>
              <Trans>我的音乐</Trans>
            </DialogTitle>
          }
        >
          {renderGroups(true)}
        </ActionListSheetContent>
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
