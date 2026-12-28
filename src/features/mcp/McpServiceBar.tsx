import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { CircleHelp, Globe, Hash, Power, RefreshCw } from "lucide-react";
import { useState } from "react";

import type {
  McpServiceState,
  McpServiceStatus,
  McpSnapshot,
} from "~/bindings";
import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import SettingsControl from "~/features/settings/SettingsControl";
import { SettingsGroup } from "~/features/settings/SettingsEntry";

/** MCP 服务控制组与其余设置页共享紧凑单列结构。 */
export default function McpServiceBar({
  snapshot,
  status,
  statusFailed,
  statusLoading,
  busy,
  pending,
  loading,
  readFailed,
  onConfigure,
  onStart,
  onStop,
  onRefresh,
  config,
  onCopyError,
  onHelp,
}: {
  snapshot: McpSnapshot | null;
  status: McpServiceStatus | null;
  statusFailed: boolean;
  statusLoading: boolean;
  busy: boolean;
  pending: string | null;
  loading: boolean;
  readFailed: boolean;
  onConfigure: (port: number) => Promise<boolean>;
  onStart: () => void;
  onStop: () => void;
  onRefresh: () => void;
  config: string;
  onCopyError: (error: unknown) => void;
  onHelp: () => void;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState<{ base: number; value: string } | null>(
    null,
  );
  const port = snapshot
    ? draft?.base === snapshot.port
      ? draft.value
      : String(snapshot.port)
    : "";
  const changed = !!snapshot && port !== String(snapshot.port);
  const valid =
    /^\d+$/.test(port) && Number(port) >= 1024 && Number(port) <= 65535;
  const unavailable = statusFailed || readFailed;
  const state: McpServiceState | "unavailable" = unavailable
    ? "unavailable"
    : pending === "start"
      ? "starting"
      : pending === "stop"
        ? "stopping"
        : (status?.state ?? "stopped");
  const disabled = busy || loading || readFailed || !snapshot;
  const controlDisabled = disabled || statusFailed || statusLoading || !status;
  const running = state === "running";
  const stopping = state === "stopping";
  const transitioning = state === "starting" || stopping;
  const canStart = state === "stopped" || state === "error";
  const portLocked = running || transitioning;
  const address = snapshot ? `http://127.0.0.1:${snapshot.port}/mcp` : "—";
  const statusLabel = unavailable
    ? t`状态不可用`
    : loading || statusLoading
      ? t`正在读取`
      : state === "starting"
        ? t`正在启动`
        : state === "running"
          ? t`运行中`
          : state === "stopping"
            ? t`正在停止`
            : state === "error"
              ? t`异常`
              : t`已关闭`;
  const spinning =
    transitioning ||
    pending === "start" ||
    pending === "stop" ||
    loading ||
    statusLoading;

  async function savePort() {
    if (valid && changed && (await onConfigure(Number(port)))) setDraft(null);
  }

  return (
    <SettingsGroup
      title={t`MCP 服务`}
      action={
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={busy}
            onClick={onRefresh}
            aria-label={readFailed ? t`重新读取 MCP 设置` : t`刷新 MCP 状态`}
            title={readFailed ? t`重新读取 MCP 设置` : t`刷新 MCP 状态`}
          >
            <RefreshCw />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onHelp}
            aria-label={t`MCP 服务帮助`}
            title={t`MCP 服务帮助`}
          >
            <CircleHelp />
          </Button>
        </div>
      }
    >
      <SettingsControl
        id="mcp-service-toggle"
        icon={Power}
        title={t`服务状态`}
        description={
          changed && !portLocked ? t`请先保存新端口后再启动服务` : undefined
        }
        compact
      >
        <div className="flex items-center gap-2.5">
          <span
            role="status"
            className="text-muted-foreground inline-flex items-center gap-1.5 text-xs"
          >
            {spinning ? (
              <Spinner className="size-3.5" />
            ) : (
              <span
                aria-hidden
                className={cn(
                  "size-2 rounded-full",
                  running
                    ? "bg-success"
                    : state === "error"
                      ? "bg-destructive"
                      : "bg-muted-foreground/40",
                )}
              />
            )}
            <span>{statusLabel}</span>
          </span>
          <Button
            id="mcp-service-toggle"
            size="sm"
            variant={running || stopping ? "destructive" : "soft"}
            disabled={
              controlDisabled ||
              transitioning ||
              (!running && changed) ||
              (!canStart && !running)
            }
            onClick={running ? onStop : onStart}
          >
            {running || stopping ? t`停止服务` : t`启动服务`}
          </Button>
        </div>
      </SettingsControl>

      <SettingsControl
        id="mcp-endpoint"
        icon={Globe}
        title={t`接入地址`}
        description={
          <code className="font-mono text-xs break-all select-all">
            {address}
          </code>
        }
        compact
      >
        <CopyButton
          variant="outline"
          size="sm"
          disabled={!snapshot}
          value={config}
          showLabel
          label={t`复制连接配置模板`}
          onError={onCopyError}
        />
      </SettingsControl>

      <SettingsControl
        id="mcp-port"
        icon={Hash}
        title={t({ message: "端口", comment: "MCP HTTP 服务监听端口" })}
        description={
          portLocked ? t`停止服务后可修改监听端口` : t`有效范围 1024 – 65535`
        }
        compact
      >
        <form
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void savePort();
          }}
        >
          <Input
            id="mcp-port"
            type="text"
            inputMode="numeric"
            pattern="[0-9]+"
            maxLength={5}
            value={port}
            disabled={disabled || portLocked}
            onChange={(event) => {
              if (snapshot)
                setDraft({ base: snapshot.port, value: event.target.value });
            }}
            aria-label={t`监听端口，范围 1024 至 65535`}
            className="h-8 w-24 font-mono text-base tabular-nums md:text-xs"
          />
          {changed ? (
            <Button type="submit" variant="soft" disabled={disabled || !valid}>
              <Trans>保存端口</Trans>
            </Button>
          ) : null}
        </form>
      </SettingsControl>
    </SettingsGroup>
  );
}
