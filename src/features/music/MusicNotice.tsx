import { Trans, useLingui } from "@lingui/react/macro";

import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";
import { describeError } from "~/lib/errors";

export function MusicError({
  error,
  retry,
  busy,
}: {
  error: unknown;
  retry?: () => void;
  busy?: boolean;
}) {
  const { t } = useLingui();
  return (
    <Alert variant="destructive">
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        <span>{describeError(error, t)}</span>
        {retry ? (
          <Button variant="outline" disabled={busy} onClick={retry}>
            <Trans>重试</Trans>
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

export function MusicEmpty({
  search,
  filtered,
  local,
  reset,
  initial,
}: {
  search?: boolean;
  filtered?: boolean;
  local?: boolean;
  reset?: () => void;
  initial?: boolean;
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>
          {initial ? (
            <Trans comment="音乐搜索初始提示">寻找喜欢的声音</Trans>
          ) : search || filtered ? (
            <Trans comment="音乐搜索无匹配结果">没有找到相关歌曲</Trans>
          ) : local ? (
            <Trans comment="音乐本地收藏、歌单或历史为空">这里还没有音乐</Trans>
          ) : (
            <Trans comment="音乐来源没有返回条目">暂时没有可用内容</Trans>
          )}
        </EmptyTitle>
        <EmptyDescription>
          {initial ? (
            <Trans>输入歌名，找到喜欢的音乐</Trans>
          ) : filtered ? (
            <Trans>换个关键词或清除筛选后再试</Trans>
          ) : search ? (
            <Trans>试试其他歌名</Trans>
          ) : local ? (
            <Trans>搜索歌曲，收藏喜欢的音乐</Trans>
          ) : (
            <Trans>稍后刷新再试</Trans>
          )}
        </EmptyDescription>
      </EmptyHeader>
      {reset ? (
        <Button variant="outline" onClick={reset}>
          {filtered ? <Trans>清除筛选</Trans> : <Trans>清除搜索</Trans>}
        </Button>
      ) : null}
    </Empty>
  );
}
