import { Trans, useLingui } from "@lingui/react/macro";
import {
  Check,
  ChevronRight,
  Copy,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CollapsibleMotion } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import type { AppError, RsyncCapabilities, RsyncToolStatus } from "~/types";

const INSTALL_COMMANDS = [
  "brew install rsync          # macOS",
  "sudo apt install rsync      # Debian / Ubuntu",
  "sudo dnf install rsync      # Fedora / RHEL",
].join("\n");

function needsInstall(status: RsyncToolStatus | undefined): boolean {
  return status?.status === "missing" || status?.status === "unsupported";
}

function available(status: RsyncToolStatus | undefined): boolean {
  return status?.status === "available";
}

export function isRsyncUnavailable(
  capabilities: RsyncCapabilities | null,
  error: AppError | null,
): boolean {
  const local = capabilities?.local;
  const remote = capabilities?.remote;
  return (
    !!error ||
    (local != null && !available(local)) ||
    (remote != null && !available(remote))
  );
}

function StatusChip({
  label,
  status,
}: {
  label: string;
  status: RsyncToolStatus;
}) {
  const { t } = useLingui();
  const summary =
    status.status === "missing"
      ? t`未找到 rsync`
      : status.status === "unsupported"
        ? t`版本不受支持（需要 3.1 或更高版本）`
        : status.status === "timeout"
          ? t`检测超时`
          : status.status === "failed"
            ? t`检测失败`
            : null;
  if (!summary) return null;
  const protocol = status.protocol;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-xs">
      <span className="text-foreground font-medium">{label}</span>
      <span className="text-muted-foreground">{summary}</span>
      {status.version ? (
        <span className="text-muted-foreground font-mono text-[11px]">
          {status.version}
          {protocol ? ` · ${t`协议 ${protocol}`}` : ""}
        </span>
      ) : null}
      {status.status === "failed" &&
      status.message &&
      status.message !== "no diagnostic" ? (
        <span className="text-muted-foreground font-mono text-[11px] break-all">
          {status.message}
        </span>
      ) : null}
    </span>
  );
}

/**
 * 紧凑可关闭的 rsync 不可用提示条：
 * - 不使用易在窄容器右侧溢出的双列 Alert，严格 `min-w-0` + 自适应换行；
 * - 默认收起多行安装命令或仅占极紧凑空间，支持关闭（关闭后由工具栏显示警告图标重新唤起）。
 */
export default function RsyncCapabilityNotice({
  capabilities,
  loading,
  error,
  onRefresh,
  onDismiss,
  defaultExpandedCommands = true,
}: {
  capabilities: RsyncCapabilities | null;
  loading: boolean;
  error: AppError | null;
  onRefresh: () => void;
  onDismiss?: () => void;
  defaultExpandedCommands?: boolean;
}) {
  const { t } = useLingui();
  const [commandsOpen, setCommandsOpen] = useState(defaultExpandedCommands);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!isRsyncUnavailable(capabilities, error)) return null;

  const local = capabilities?.local;
  const remote = capabilities?.remote;
  const localNeedsInstall = needsInstall(local);
  const remoteNeedsInstall = needsInstall(remote);
  const needsCommands = localNeedsInstall || remoteNeedsInstall;

  const installHint =
    localNeedsInstall && remoteNeedsInstall
      ? t`在本机和远端服务器上执行对应命令。`
      : localNeedsInstall
        ? t`在本机终端执行对应命令。`
        : t`在远端服务器上执行对应命令。`;

  async function copyCommands() {
    try {
      await copyPlainText(INSTALL_COMMANDS);
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch (error) {
      toast.error(t`复制失败`, { description: describeError(error, t) });
    }
  }

  return (
    <div
      role="alert"
      data-slot="inline-notice"
      data-tone="warning"
      data-ssh-rsync-notice=""
      className="border-warning/30 bg-warning/8 flex min-w-0 shrink-0 flex-col gap-2 border-b px-3 py-2 text-xs"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-warning inline-flex shrink-0 items-center gap-1.5 font-medium">
            <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
            <Trans>rsync 暂不可用</Trans>
          </span>
          {error ? (
            <span className="text-muted-foreground min-w-0 wrap-break-word">
              {describeError(error, t)}
            </span>
          ) : null}
          {local && !available(local) ? (
            <StatusChip label={t`本机`} status={local} />
          ) : null}
          {remote && !available(remote) ? (
            <StatusChip label={t`远端`} status={remote} />
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {needsCommands ? (
            <Button
              variant="ghost"
              size="xs"
              aria-expanded={commandsOpen}
              onClick={() => setCommandsOpen((open) => !open)}
            >
              <ChevronRight
                data-icon="inline-start"
                className={`transition-transform duration-150 motion-reduce:transition-none ${commandsOpen ? "rotate-90" : ""}`}
              />
              <Trans>安装指引</Trans>
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="xs"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? (
              <LoaderCircle
                className="motion-safe:animate-spin"
                data-icon="inline-start"
              />
            ) : (
              <RefreshCw data-icon="inline-start" />
            )}
            <Trans>重新检测</Trans>
          </Button>
          {onDismiss ? (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t`关闭`}
              title={t`收起提示`}
              onClick={onDismiss}
            >
              <X />
            </Button>
          ) : null}
        </div>
      </div>

      <CollapsibleMotion open={needsCommands && commandsOpen}>
        <div className="border-border/70 bg-background/85 flex min-w-0 flex-col gap-1.5 rounded-lg border px-2.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground text-[11px]">
              {installHint}
            </span>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => void copyCommands()}
            >
              {copied ? (
                <Check className="text-success" data-icon="inline-start" />
              ) : (
                <Copy data-icon="inline-start" />
              )}
              <Trans>复制安装命令</Trans>
            </Button>
          </div>
          <pre className="bg-muted/60 text-foreground max-w-full overflow-x-auto rounded-md px-2.5 py-1.5 font-mono text-[11px] leading-relaxed">
            <code>{INSTALL_COMMANDS}</code>
          </pre>
        </div>
      </CollapsibleMotion>
    </div>
  );
}
