import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  HardDrive,
  LayoutList,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CollapsibleMotion } from "~/components/motion";
import { Button } from "~/components/ui/button";
import { SearchInput, SurfacePanel } from "~/components/workbench";
import { copyPlainText } from "~/lib/clipboard";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { useSettingsStore } from "~/store/settings";
import type { SystemStats } from "~/types";

function Section({
  title,
  icon,
  action,
  children,
}: {
  title: ReactNode;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SurfacePanel
      variant="inset"
      title={
        <span className="text-foreground inline-flex items-center gap-1.5 text-[13px] font-medium">
          {icon}
          <span className="min-w-0 truncate">{title}</span>
        </span>
      }
      action={action}
      className="flex min-w-0 flex-col p-3.5"
    >
      {children}
    </SurfacePanel>
  );
}

function EmptyHint({ text }: { text?: ReactNode }) {
  return (
    <p className="text-muted-foreground py-6 text-center text-xs">
      {text ?? <Trans>暂无数据</Trans>}
    </p>
  );
}

/** 用量条；磁盘越满，填充色越接近警告 / 危险。 */
function UsageBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none",
          clamped >= 90
            ? "bg-destructive"
            : clamped >= 75
              ? "bg-warning"
              : "bg-primary",
        )}
        style={{
          width: `${clamped}%`,
        }}
      />
    </div>
  );
}

export function DisksSection({ disks }: { disks: SystemStats["disks"] }) {
  return (
    <Section
      title={<Trans>磁盘挂载</Trans>}
      icon={<HardDrive className="text-muted-foreground size-4" />}
      action={
        disks.length > 0 ? (
          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
            {disks.length}
          </span>
        ) : null
      }
    >
      {disks.length === 0 ? (
        <EmptyHint />
      ) : (
        <div className="divide-border/60 flex flex-col divide-y">
          {disks.map((disk) => {
            const percent = disk.total > 0 ? (disk.used / disk.total) * 100 : 0;
            const availableText = formatBytes(disk.available);
            const toneClass =
              percent >= 90
                ? "text-destructive"
                : percent >= 75
                  ? "text-warning"
                  : "text-foreground";
            return (
              <div
                key={`${disk.filesystem}-${disk.mount}`}
                className="flex flex-col gap-1.5 py-2.5 text-xs first:pt-0.5 last:pb-0.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="text-foreground truncate font-mono font-medium">
                      {disk.mount}
                    </span>
                    <span className="text-muted-foreground truncate text-[11px]">
                      {disk.filesystem}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 font-mono font-semibold tabular-nums",
                      toneClass,
                    )}
                  >
                    {percent.toFixed(0)}%
                  </span>
                </div>
                <UsageBar percent={percent} />
                <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span>
                    {formatBytes(disk.used)} / {formatBytes(disk.total)}
                  </span>
                  <span>
                    <Trans>可用 {availableText}</Trans>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

type ProcessSortKey = "cpu" | "memory" | "pid";

function ProcessSortHeader({
  column,
  label,
  sortKey,
  sortDir,
  alignEnd = false,
  onToggle,
}: {
  column: ProcessSortKey;
  label: ReactNode;
  sortKey: ProcessSortKey;
  sortDir: "asc" | "desc";
  alignEnd?: boolean;
  onToggle: (column: ProcessSortKey) => void;
}) {
  const active = sortKey === column;
  const Icon = sortDir === "asc" ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      onClick={() => onToggle(column)}
      className={cn(
        "hover:text-foreground inline-flex cursor-pointer items-center gap-0.5 transition-colors outline-none",
        alignEnd && "justify-end",
        active && "text-foreground font-semibold",
      )}
    >
      <span>{label}</span>
      {active ? <Icon className="size-3 shrink-0" /> : null}
    </button>
  );
}

function ProcessRow({
  proc,
  cpuCores,
  expanded,
  copied,
  onToggleExpand,
  onCopyCommand,
}: {
  proc: SystemStats["topProcesses"][number];
  cpuCores: SystemStats["cpuCores"];
  expanded: boolean;
  copied: boolean;
  onToggleExpand: () => void;
  onCopyCommand: () => void;
}) {
  const { t } = useLingui();
  const cpuText = `${proc.cpu.toFixed(1)}%`;
  const coreUsage = (proc.cpu / 100).toFixed(2);
  const machineCpu =
    cpuCores != null && cpuCores > 0 ? proc.cpu / cpuCores : null;
  const machinePercent = machineCpu?.toFixed(1);
  const cpuDescription =
    machineCpu != null
      ? t`占用约 ${coreUsage} 个逻辑核，整机占比 ${machinePercent}%；100% 表示占满 1 个逻辑核`
      : t`占用约 ${coreUsage} 个逻辑核；100% 表示占满 1 个逻辑核`;

  return (
    <div
      data-ssh-process-row=""
      className={cn(
        "group/proc flex flex-col rounded-md px-1.5 py-2 transition-colors md:py-1.5",
        expanded ? "bg-muted/50" : "hover:bg-muted/40",
      )}
    >
      {/* 移动端：双行进程卡片，命令完整可读且不与指标列碰撞 */}
      <div className="flex flex-col gap-1.5 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleExpand}
            title={proc.command}
            className="text-foreground focus-visible:ring-ring min-h-9 min-w-0 flex-1 cursor-pointer truncate rounded-sm text-left font-mono text-xs font-medium outline-none focus-visible:ring-2"
          >
            {proc.command}
          </button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t`复制`}
            title={t`复制`}
            className="shrink-0"
            onClick={onCopyCommand}
          >
            {copied ? (
              <Check className="text-success size-3.5" />
            ) : (
              <Copy className="size-3.5" />
            )}
          </Button>
        </div>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
          <span>PID {proc.pid}</span>
          <span className="max-w-28 truncate font-sans">{proc.user}</span>
          <span className="text-foreground ml-auto" title={cpuDescription}>
            CPU {cpuText}
          </span>
          <span className="text-foreground">MEM {proc.memory.toFixed(1)}%</span>
        </div>
      </div>

      {/* 桌面端：紧凑 6 列表格行 */}
      <div className="hidden grid-cols-[3rem_5rem_5.5rem_5.5rem_minmax(0,1fr)_1.5rem] items-center gap-x-2 text-xs md:grid">
        <span className="text-muted-foreground text-right font-mono tabular-nums">
          {proc.pid}
        </span>
        <span className="truncate">{proc.user}</span>
        <span
          data-ssh-process-cpu=""
          title={cpuDescription}
          className="flex min-w-0 items-center gap-1.5 tabular-nums"
        >
          <span className="min-w-[7ch] shrink-0 text-right font-mono">
            {cpuText}
          </span>
          {machineCpu != null ? (
            <span
              aria-hidden
              className="bg-muted h-1 min-w-0 flex-1 overflow-hidden rounded-full"
            >
              <span
                className="block h-full rounded-full bg-(--viz-1)"
                style={{
                  width: `${Math.max(0, Math.min(100, machineCpu))}%`,
                }}
              />
            </span>
          ) : null}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 tabular-nums">
          <span className="min-w-[6ch] shrink-0 text-right font-mono">
            {proc.memory.toFixed(1)}%
          </span>
          <span className="bg-muted h-1 min-w-0 flex-1 overflow-hidden rounded-full">
            <span
              className="block h-full rounded-full bg-(--viz-3)"
              style={{
                width: `${Math.min(100, proc.memory)}%`,
              }}
            />
          </span>
        </span>
        <button
          type="button"
          onClick={onToggleExpand}
          title={proc.command}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring min-w-0 cursor-pointer truncate rounded-sm text-left font-mono transition-colors outline-none focus-visible:ring-2"
        >
          {proc.command}
        </button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t`复制`}
          title={t`复制`}
          className="size-6 shrink-0 md:opacity-0 md:group-focus-within/proc:opacity-100 md:group-hover/proc:opacity-100 pointer-coarse:opacity-100"
          onClick={onCopyCommand}
        >
          {copied ? (
            <Check className="text-success size-3" />
          ) : (
            <Copy className="size-3" />
          )}
        </Button>
      </div>
      <CollapsibleMotion open={expanded}>
        <div className="bg-background/90 border-border/70 text-foreground mt-1.5 rounded-md border px-2.5 py-2 font-mono text-xs break-all md:px-2 md:py-1.5 md:text-[11px]">
          {proc.command}
        </div>
      </CollapsibleMotion>
    </div>
  );
}

export function ProcessesSection({
  processes,
  cpuCores,
}: {
  processes: SystemStats["topProcesses"];
  cpuCores: SystemStats["cpuCores"];
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<ProcessSortKey>("cpu");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expandedPid, setExpandedPid] = useState<number | null>(null);
  const [copiedPid, setCopiedPid] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  function toggleSort(key: ProcessSortKey) {
    if (sortKey === key) {
      setSortDir((dir) => (dir === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "pid" ? "asc" : "desc");
    }
  }

  async function copyCommand(proc: SystemStats["topProcesses"][number]) {
    try {
      await copyPlainText(proc.command);
      setCopiedPid(proc.pid);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopiedPid(null), 1500);
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? processes.filter(
        (proc) =>
          proc.command.toLowerCase().includes(normalized) ||
          proc.user.toLowerCase().includes(normalized) ||
          String(proc.pid).includes(normalized),
      )
    : processes;

  const sorted = [...filtered].sort((a, b) => {
    const diff =
      sortKey === "cpu"
        ? a.cpu - b.cpu
        : sortKey === "memory"
          ? a.memory - b.memory
          : a.pid - b.pid;
    return sortDir === "desc" ? -diff : diff;
  });

  return (
    <Section
      title={<Trans>Top 进程</Trans>}
      icon={<LayoutList className="text-muted-foreground size-4" />}
      action={
        processes.length > 0 ? (
          <div className="hidden w-44 md:block">
            <SearchInput
              materialVariant={liquid ? "field" : "control"}
              size={liquid ? "sm" : "default"}
              value={query}
              onValueChange={setQuery}
              placeholder={t`筛选进程…`}
              aria-label={t`筛选进程`}
              className={cn(!liquid && "md:h-7")}
            />
          </div>
        ) : null
      }
    >
      {processes.length > 0 ? (
        <div className="mb-2.5 md:hidden">
          <SearchInput
            materialVariant={liquid ? "field" : "control"}
            value={query}
            onValueChange={setQuery}
            placeholder={t`筛选进程…`}
            aria-label={t`筛选进程`}
          />
        </div>
      ) : null}
      {processes.length === 0 ? (
        <EmptyHint />
      ) : sorted.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <p className="text-muted-foreground text-xs">
            <Trans>无匹配结果</Trans>
          </p>
          <Button variant="soft" size="xs" onClick={() => setQuery("")}>
            <Trans>清除筛选</Trans>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col">
          {/* 移动端排序栏 */}
          <div className="border-border/70 flex items-center gap-1.5 border-b pb-2 md:hidden">
            {(
              [
                { key: "cpu", label: <Trans>CPU</Trans> },
                { key: "memory", label: <Trans>内存</Trans> },
                { key: "pid", label: <Trans>PID</Trans> },
              ] as const
            ).map((col) => (
              <button
                key={col.key}
                type="button"
                onClick={() => toggleSort(col.key)}
                className={cn(
                  "min-h-8 cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors [-webkit-tap-highlight-color:transparent]",
                  sortKey === col.key
                    ? "bg-accent-soft text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {col.label}
                {sortKey === col.key ? (sortDir === "desc" ? " ↓" : " ↑") : ""}
              </button>
            ))}
          </div>

          <div className="border-border/70 text-muted-foreground hidden grid-cols-[3rem_5rem_5.5rem_5.5rem_minmax(0,1fr)_1.5rem] items-center gap-x-2 border-b px-1.5 pb-1.5 text-[11px] font-medium md:grid">
            <ProcessSortHeader
              column="pid"
              label={<Trans>PID</Trans>}
              sortKey={sortKey}
              sortDir={sortDir}
              alignEnd
              onToggle={toggleSort}
            />
            <span>
              <Trans>用户</Trans>
            </span>
            <ProcessSortHeader
              column="cpu"
              label={<Trans>CPU · 单核</Trans>}
              sortKey={sortKey}
              sortDir={sortDir}
              onToggle={toggleSort}
            />
            <ProcessSortHeader
              column="memory"
              label={<Trans>内存</Trans>}
              sortKey={sortKey}
              sortDir={sortDir}
              onToggle={toggleSort}
            />
            <span>
              <Trans>命令</Trans>
            </span>
            <span aria-hidden />
          </div>
          <div className="divide-border/45 flex flex-col divide-y pt-0.5">
            {sorted.map((proc) => (
              <ProcessRow
                key={proc.pid}
                proc={proc}
                cpuCores={cpuCores}
                expanded={expandedPid === proc.pid}
                copied={copiedPid === proc.pid}
                onToggleExpand={() =>
                  setExpandedPid((current) =>
                    current === proc.pid ? null : proc.pid,
                  )
                }
                onCopyCommand={() => void copyCommand(proc)}
              />
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

export { Section as MonitorSection };
