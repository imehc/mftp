import { Trans, useLingui } from "@lingui/react/macro";
import {
  Clock3,
  Compass,
  Download,
  Heart,
  ListFilter,
  ListMusic,
  Music2,
  Search,
  TriangleAlert,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { InlineErrorBanner, StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";

export function MusicError({
  error,
  retry,
  busy,
  variant = "inline",
  className,
}: {
  error: unknown;
  retry?: () => void;
  busy?: boolean;
  variant?: "inline" | "panel";
  className?: string;
}) {
  const { t } = useLingui();
  const description = describeError(error, t);

  if (variant === "panel") {
    return (
      <StateView
        kind="error"
        className={className}
        icon={<TriangleAlert className="size-4" />}
        title={<Trans>加载失败</Trans>}
        description={description}
        action={
          retry ? (
            <Button variant="soft" size="sm" disabled={busy} onClick={retry}>
              <Trans>重试</Trans>
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <InlineErrorBanner
      className={className}
      action={
        retry ? (
          <Button variant="outline" size="xs" disabled={busy} onClick={retry}>
            <Trans>重试</Trans>
          </Button>
        ) : undefined
      }
    >
      {description}
    </InlineErrorBanner>
  );
}

export type MusicEmptyKind =
  "discover" | "favorites" | "recent" | "playlist" | "downloads" | "queue";

function emptyIcon(
  kind?: MusicEmptyKind,
  search?: boolean,
  filtered?: boolean,
) {
  if (filtered) return <ListFilter className="size-4" />;
  if (search) return <Search className="size-4" />;
  switch (kind) {
    case "discover":
      return <Compass className="size-4" />;
    case "favorites":
      return <Heart className="size-4" />;
    case "recent":
      return <Clock3 className="size-4" />;
    case "playlist":
      return <ListMusic className="size-4" />;
    case "downloads":
      return <Download className="size-4" />;
    case "queue":
      return <Music2 className="size-4" />;
    default:
      return <Music2 className="size-4" />;
  }
}

export function MusicEmpty({
  search,
  filtered,
  local,
  reset,
  initial,
  kind,
  action,
  className,
}: {
  search?: boolean;
  filtered?: boolean;
  local?: boolean;
  reset?: () => void;
  initial?: boolean;
  kind?: MusicEmptyKind;
  action?: ReactNode;
  className?: string;
}) {
  const resolvedAction =
    action ??
    (reset ? (
      <Button variant="soft" size="sm" onClick={reset}>
        {filtered ? <Trans>清除筛选</Trans> : <Trans>清除搜索</Trans>}
      </Button>
    ) : undefined);

  return (
    <StateView
      kind="empty"
      className={className}
      icon={emptyIcon(kind, search, filtered)}
      title={
        initial ? (
          <Trans comment="音乐搜索初始提示">寻找喜欢的声音</Trans>
        ) : search || filtered ? (
          <Trans comment="音乐搜索无匹配结果">没有找到相关歌曲</Trans>
        ) : local ? (
          <Trans comment="音乐本地收藏、歌单或历史为空">这里还没有音乐</Trans>
        ) : (
          <Trans comment="音乐来源没有返回条目">暂时没有可用内容</Trans>
        )
      }
      description={
        initial ? (
          <Trans>输入歌名，找到喜欢的音乐</Trans>
        ) : filtered ? (
          <Trans>换个关键词或清除筛选后再试</Trans>
        ) : search ? (
          <Trans>试试其他歌名</Trans>
        ) : local ? (
          <Trans>搜索歌曲，收藏喜欢的音乐</Trans>
        ) : (
          <Trans>稍后刷新再试</Trans>
        )
      }
      action={resolvedAction}
    />
  );
}
