import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { describeError } from "~/lib/errors";

import type { GameHistoryRecord } from "../engine/history";
import { replayQuery } from "./queries";
import { replayRepository } from "./repository";

export function ReplayHistoryAction({ record }: { record: GameHistoryRecord }) {
  return record.replay ? <AvailableReplayAction record={record} /> : null;
}

function AvailableReplayAction({ record }: { record: GameHistoryRecord }) {
  const { t } = useLingui();
  const location = useLocation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const query = useQuery({
    ...replayQuery(record.id),
    enabled: record.replay === "ready",
  });
  if (query.data)
    return (
      <Button className="self-start" asChild>
        <Link
          to="/games/replay/$recordId"
          params={{ recordId: record.id }}
          search={{ from: location.href }}
        >
          <Play />
          <Trans comment="查看这局已结束游戏的完整过程">回放</Trans>
        </Link>
      </Button>
    );
  if (query.isPending && query.isFetching)
    return (
      <p className="app-description">
        <Trans>正在读取回放…</Trans>
      </p>
    );
  const failed = record.replay === "failed" || record.replay === "saving";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p
        className="app-description"
        role={query.error || error ? "alert" : undefined}
      >
        {query.error || error ? (
          describeError(query.error ?? error, t)
        ) : failed ? (
          <Trans>回放尚未保存</Trans>
        ) : record.replay === "incomplete" ? (
          <Trans>回放不完整</Trans>
        ) : record.replay === "evicted" ? (
          <Trans>回放已移除</Trans>
        ) : (
          <Trans>暂无回放数据</Trans>
        )}
      </p>
      {query.error || failed ? (
        <Button
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            setError(null);
            try {
              if (failed) await replayRepository.retry(record.id);
              await query.refetch();
            } catch (cause) {
              setError(cause);
            } finally {
              setSaving(false);
            }
          }}
        >
          <Trans>重试</Trans>
        </Button>
      ) : null}
    </div>
  );
}
