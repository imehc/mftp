import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { Globe, Hash, Power } from "lucide-react";
import { useState } from "react";

import type {
  McpServiceState,
  McpServiceStatus,
  McpSnapshot,
} from "~/bindings";
import { CopyButton } from "~/components/CopyButton";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import SettingsControl from "~/features/settings/SettingsControl";
import { SettingsGroup } from "~/features/settings/SettingsEntry";

import McpTextInput from "./McpTextInput";

/** 服务连接设置保留局部状态与操作，页面动作由统一标题栏承载。 */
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
  config,
  onCopyError,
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
  config: string;
  onCopyError: (error: unknown) => void;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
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
    <SettingsGroup title={t`服务连接`}>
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
            size={liquid ? "lg" : "sm"}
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
          size={liquid ? "lg" : "sm"}
          disabled={!snapshot}
          value={config}
          showLabel
          label={t`复制配置`}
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
          data-mcp-port-form=""
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void savePort();
          }}
        >
          <McpTextInput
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
            <Button
              type="submit"
              variant="soft"
              size={liquid ? "lg" : "default"}
              disabled={disabled || !valid}
            >
              <Trans>保存端口</Trans>
            </Button>
          ) : null}
        </form>
      </SettingsControl>
    </SettingsGroup>
  );
}
