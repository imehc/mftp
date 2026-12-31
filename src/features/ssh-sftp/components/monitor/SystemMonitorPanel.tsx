import { plural } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Cpu,
  MemoryStick,
  Network,
  RefreshCw,
  Server,
} from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { InlineErrorBanner } from "~/components/workbench";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { TimeSeriesCard } from "~/features/ssh-sftp/components/monitor/MonitorCharts";
import {
  DisksSection,
  ProcessesSection,
} from "~/features/ssh-sftp/components/monitor/MonitorSections";
import { useSystemMonitor } from "~/features/ssh-sftp/components/monitor/useSystemMonitor";
import { useSshPaneScroll } from "~/features/ssh-sftp/SshSftpMaterial";
import { describeError } from "~/lib/errors";
import { formatBytes } from "~/lib/format";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import type { Session, SystemStats } from "~/types";

import { type ChartFocus, MonitorChartFocus } from "./MonitorChartFocus";
import {
  MonitorRefreshButton,
  MonitorRefreshControls,
} from "./MonitorRefreshControls";

interface Props {
  session: Session;
}

const pct = (value: number) => `${value.toFixed(1)}%`;

/// 用于乐观首屏的清零快照，使布局在首个采样往返（约 1.2s）期间立即可见。
const PLACEHOLDER: SystemStats = {
  os: "",
  hostname: null,
  uptimeSecs: null,
  cpu: {
    user: 0,
    nice: 0,
    system: 0,
    idle: 100,
    used: 0,
  },
  cpuCores: null,
  load: null,
  memory: {
    total: 0,
    used: 0,
    available: 0,
    free: 0,
    cached: 0,
    swapTotal: 0,
    swapUsed: 0,
  },
  disks: [],
  network: [],
  diskIo: [],
  topProcesses: [],
};

function usageToneClass(percent: number): string {
  if (percent >= 90) return "text-destructive";
  if (percent >= 75) return "text-warning";
  return "text-foreground";
}

export default function SystemMonitorPanel({ session }: Props) {
  const { t } = useLingui();
  const [chartFocus, setChartFocus] = useState<ChartFocus>("all");
  const {
    data,
    history,
    loading,
    error,
    paused,
    refresh,
    retry,
    intervalMs,
    setIntervalMs,
    lastUpdated,
  } = useSystemMonitor(session);
  const ready = !!data;
  const desktop = useDesktopLayout();
  const { ref: scrollRef, liquid } = useSshPaneScroll(session.id);
  const stats = data ?? PLACEHOLDER;
  const memPct =
    stats.memory.total > 0 ? (stats.memory.used / stats.memory.total) * 100 : 0;
  const last = history.length > 0 ? history[history.length - 1] : null;
  const formatUptimeValue = formatUptime(t, stats.uptimeSecs ?? 0);
  const load1 = stats.load?.load1.toFixed(2);
  const load5 = stats.load?.load5.toFixed(2);
  const load15 = stats.load?.load15.toFixed(2);
  const cpuUserPct = pct(stats.cpu.user);
  const cpuSysPct = pct(stats.cpu.system);
  const swapUsed = formatBytes(stats.memory.swapUsed);
  const swapTotal = formatBytes(stats.memory.swapTotal);

  const showCompute = chartFocus === "all" || chartFocus === "compute";
  const showIo = chartFocus === "all" || chartFocus === "io";
  const tallCharts = chartFocus !== "all";

  return (
    <div
      ref={scrollRef}
      data-ssh-scroll-pane=""
      data-ssh-monitor=""
      className="workbench-pane bg-background flex h-full flex-col [--viz-1:var(--chart-1)] [--viz-2:var(--chart-2)] [--viz-3:var(--chart-3)]"
    >
      {/* 刷新紧邻主机名称；频率与时间保持稳定占位，窄容器按可用空间折行。 */}
      <div
        data-ssh-pane-fixed=""
        data-material-paint-region=""
        data-ssh-monitor-toolbar=""
        className="border-border/80 flex min-h-11 shrink-0 items-center gap-x-2 border-b px-3 py-1 md:h-11 md:gap-x-3 md:py-0"
      >
        <div
          data-ssh-monitor-identity=""
          className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden text-xs"
        >
          <span className="text-foreground inline-flex min-w-0 items-center gap-1.5 font-medium">
            <span
              aria-hidden
              className={cn(
                "size-2 shrink-0 rounded-full",
                error
                  ? "bg-destructive"
                  : loading
                    ? "bg-warning motion-safe:animate-pulse"
                    : ready
                      ? "bg-success"
                      : "bg-muted-foreground/40",
              )}
            />
            <Server
              aria-hidden
              className="text-muted-foreground size-3.5 shrink-0"
            />
            <span className="truncate">
              {ready ? (stats.hostname ?? stats.os) : session.title}
            </span>
          </span>
          {liquid ? (
            <MonitorRefreshButton loading={loading} refresh={refresh} />
          ) : null}
          {ready && stats.os ? (
            <span
              data-ssh-monitor-os=""
              className="text-muted-foreground hidden shrink truncate sm:inline"
            >
              {stats.os}
            </span>
          ) : null}
          {ready && stats.cpuCores != null ? (
            <span className="text-muted-foreground hidden shrink-0 whitespace-nowrap tabular-nums md:inline">
              <Plural
                value={{ cpuCoreCount: stats.cpuCores }}
                one="# 核"
                other="# 核"
              />
            </span>
          ) : null}
          {ready && stats.uptimeSecs != null ? (
            <span
              data-ssh-monitor-uptime=""
              className="text-muted-foreground hidden shrink-0 whitespace-nowrap tabular-nums lg:inline"
            >
              <Trans>运行 {formatUptimeValue}</Trans>
            </span>
          ) : null}
          {ready && stats.load ? (
            <span
              data-ssh-monitor-load=""
              className="text-muted-foreground hidden shrink-0 font-mono whitespace-nowrap tabular-nums xl:inline"
            >
              <Trans>
                负载 {load1} / {load5} / {load15}
              </Trans>
            </span>
          ) : null}
        </div>

        <MonitorRefreshControls
          showManualRefresh={!liquid}
          lastUpdated={lastUpdated}
          loading={loading}
          intervalMs={intervalMs}
          setIntervalMs={setIntervalMs}
          refresh={refresh}
        />
      </div>

      {!desktop &&
      ready &&
      (stats.os ||
        stats.cpuCores != null ||
        stats.uptimeSecs != null ||
        stats.load) ? (
        <div
          data-ssh-pane-fixed=""
          className="border-border/60 bg-canvas/35 text-muted-foreground flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 border-b px-3 py-1.5 text-[11px] tabular-nums"
        >
          {stats.os ? <span className="truncate">{stats.os}</span> : null}
          {stats.cpuCores != null ? (
            <span className="shrink-0 whitespace-nowrap">
              <Plural
                value={{ cpuCoreCount: stats.cpuCores }}
                one="# 核"
                other="# 核"
              />
            </span>
          ) : null}
          {stats.uptimeSecs != null ? (
            <span className="shrink-0 whitespace-nowrap">
              <Trans>运行 {formatUptimeValue}</Trans>
            </span>
          ) : null}
          {stats.load ? (
            <span className="shrink-0 font-mono whitespace-nowrap">
              <Trans>
                负载 {load1} / {load5} / {load15}
              </Trans>
            </span>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div
          data-ssh-pane-fixed=""
          className="border-border/70 shrink-0 border-b px-3 py-2"
        >
          <InlineErrorBanner
            action={
              <Button
                variant="outline"
                size="xs"
                onClick={retry}
                disabled={loading}
              >
                {desktop ? <RefreshCw data-icon="inline-start" /> : null}
                <Trans>重试</Trans>
              </Button>
            }
          >
            <span>{describeError(error, t)}</span>
            {ready ? (
              <span className="ml-2 opacity-80">
                <Trans>当前显示上次采样</Trans>
              </span>
            ) : null}
            {paused ? (
              <span className="ml-2 opacity-80">
                <Trans>连续失败，已暂停刷新</Trans>
              </span>
            ) : null}
          </InlineErrorBanner>
        </div>
      ) : null}

      <div
        data-ssh-pane-scroller=""
        className="app-scroll-safe-end min-h-0 flex-1 overflow-y-auto px-3 py-3 md:px-4"
      >
        <div
          data-ssh-monitor-content=""
          className="mx-auto flex max-w-6xl flex-col gap-4"
        >
          {/* 单一外框内的 4 格核心 KPI 速览条：0.5 秒掌握整机 CPU / 内存 / 网络 / 磁盘吞吐。 */}
          <section
            data-ssh-monitor-summary=""
            aria-label={t`核心指标`}
            className="border-border bg-card divide-border/70 grid grid-cols-2 overflow-hidden rounded-xl border lg:grid-cols-4 lg:divide-x"
          >
            {/* CPU */}
            <div className="border-border/70 flex flex-col justify-between gap-2 border-r border-b p-3 sm:p-3.5 lg:border-r-0 lg:border-b-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                  <Cpu aria-hidden className="size-3.5" />
                  <Trans>CPU</Trans>
                </span>
                <span
                  className={cn(
                    "font-mono text-lg leading-none font-semibold tabular-nums",
                    ready
                      ? usageToneClass(stats.cpu.used)
                      : "text-muted-foreground",
                  )}
                >
                  {ready ? pct(stats.cpu.used) : "—"}
                </span>
              </div>
              <div className="bg-muted flex h-1.5 w-full overflow-hidden rounded-full">
                <span
                  className="h-full bg-(--viz-1) transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${Math.min(100, stats.cpu.user)}%` }}
                />
                <span
                  className="h-full bg-(--viz-2) transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${Math.min(100, stats.cpu.system)}%` }}
                />
              </div>
              <p className="text-muted-foreground truncate text-[11px] tabular-nums">
                {ready ? (
                  <Trans>
                    用户 {cpuUserPct} · 系统 {cpuSysPct}
                  </Trans>
                ) : (
                  <Trans>等待监控数据</Trans>
                )}
              </p>
            </div>

            {/* 内存 */}
            <div className="border-border/70 flex flex-col justify-between gap-2 border-b p-3 sm:p-3.5 lg:border-b-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                  <MemoryStick aria-hidden className="size-3.5" />
                  <Trans>内存</Trans>
                </span>
                <span
                  className={cn(
                    "font-mono text-lg leading-none font-semibold tabular-nums",
                    ready ? usageToneClass(memPct) : "text-muted-foreground",
                  )}
                >
                  {ready ? pct(memPct) : "—"}
                </span>
              </div>
              <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
                <span
                  className="block h-full rounded-full bg-(--viz-3) transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${Math.min(100, memPct)}%` }}
                />
              </div>
              <p className="text-muted-foreground truncate text-[11px] tabular-nums">
                {ready && stats.memory.total > 0 ? (
                  <>
                    {formatBytes(stats.memory.used)} /{" "}
                    {formatBytes(stats.memory.total)}
                    {stats.memory.swapTotal > 0 ? (
                      <>
                        {" · "}
                        <Trans>
                          交换 {swapUsed} / {swapTotal}
                        </Trans>
                      </>
                    ) : null}
                  </>
                ) : (
                  "—"
                )}
              </p>
            </div>

            {/* 网络速率 */}
            <div className="border-border/70 flex flex-col justify-between gap-2 border-r p-3 sm:p-3.5 lg:border-r-0">
              <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                <Network aria-hidden className="size-3.5" />
                <Trans>网络</Trans>
              </span>
              <div className="flex flex-col gap-1 font-mono text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground inline-flex items-center gap-1 text-[11px]">
                    <ArrowDown aria-hidden className="size-3 text-(--viz-1)" />
                    <Trans>下载</Trans>
                  </span>
                  <span className="text-foreground font-semibold">
                    {last ? `${formatBytes(last.rx)}/s` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground inline-flex items-center gap-1 text-[11px]">
                    <ArrowUp aria-hidden className="size-3 text-(--viz-2)" />
                    <Trans>上传</Trans>
                  </span>
                  <span className="text-foreground font-semibold">
                    {last ? `${formatBytes(last.tx)}/s` : "—"}
                  </span>
                </div>
              </div>
            </div>

            {/* 磁盘 I/O */}
            <div className="flex flex-col justify-between gap-2 p-3.5">
              <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                <Activity aria-hidden className="size-3.5" />
                <Trans>磁盘 I/O</Trans>
              </span>
              <div className="flex flex-col gap-1 font-mono text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground inline-flex items-center gap-1.5 text-[11px]">
                    <span
                      aria-hidden
                      className="size-2 rounded-full bg-(--viz-1)"
                    />
                    <Trans>读取</Trans>
                  </span>
                  <span className="text-foreground font-semibold">
                    {last ? `${formatBytes(last.read)}/s` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground inline-flex items-center gap-1.5 text-[11px]">
                    <span
                      aria-hidden
                      className="size-2 rounded-full bg-(--viz-2)"
                    />
                    <Trans>写入</Trans>
                  </span>
                  <span className="text-foreground font-semibold">
                    {last ? `${formatBytes(last.write)}/s` : "—"}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* 趋势图表区：支持切换「全部 / 计算 / 吞吐」聚焦查看。 */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-muted-foreground text-xs font-medium tracking-wide">
                <Trans>实时趋势</Trans>
              </h2>
              <MonitorChartFocus value={chartFocus} onChange={setChartFocus} />
            </div>

            <div
              data-ssh-monitor-charts=""
              className="grid grid-cols-1 gap-3 md:grid-cols-2"
            >
              {showCompute ? (
                <>
                  <TimeSeriesCard
                    title={<Trans>CPU</Trans>}
                    icon={<Cpu className="text-muted-foreground size-3.5" />}
                    current={ready ? pct(stats.cpu.used) : "—"}
                    series={[
                      {
                        key: "cpu",
                        colorVar: "--viz-1",
                        label: <Trans>CPU</Trans>,
                      },
                    ]}
                    points={history}
                    unit="percent"
                    tall={tallCharts}
                  />
                  <TimeSeriesCard
                    title={<Trans>内存</Trans>}
                    icon={
                      <MemoryStick className="text-muted-foreground size-3.5" />
                    }
                    current={ready ? pct(memPct) : "—"}
                    series={[
                      {
                        key: "mem",
                        colorVar: "--viz-3",
                        label: <Trans>内存</Trans>,
                      },
                    ]}
                    points={history}
                    unit="percent"
                    tall={tallCharts}
                  />
                </>
              ) : null}
              {showIo ? (
                <>
                  <TimeSeriesCard
                    title={<Trans>网络</Trans>}
                    icon={
                      <Network className="text-muted-foreground size-3.5" />
                    }
                    series={[
                      {
                        key: "rx",
                        colorVar: "--viz-1",
                        label: <Trans>下载</Trans>,
                        current: last ? `${formatBytes(last.rx)}/s` : undefined,
                      },
                      {
                        key: "tx",
                        colorVar: "--viz-2",
                        label: <Trans>上传</Trans>,
                        current: last ? `${formatBytes(last.tx)}/s` : undefined,
                      },
                    ]}
                    points={history}
                    unit="rate"
                    tall={tallCharts}
                  />
                  <TimeSeriesCard
                    title={<Trans>磁盘 I/O</Trans>}
                    icon={
                      <Activity className="text-muted-foreground size-3.5" />
                    }
                    series={[
                      {
                        key: "read",
                        colorVar: "--viz-1",
                        label: <Trans>读取</Trans>,
                        current: last
                          ? `${formatBytes(last.read)}/s`
                          : undefined,
                      },
                      {
                        key: "write",
                        colorVar: "--viz-2",
                        label: <Trans>写入</Trans>,
                        current: last
                          ? `${formatBytes(last.write)}/s`
                          : undefined,
                      },
                    ]}
                    points={history}
                    unit="rate"
                    tall={tallCharts}
                  />
                </>
              ) : null}
            </div>
          </div>

          {/* 宽屏双栏：左磁盘挂载、右可排序可筛选的 Top 进程表。 */}
          {ready ? (
            <div
              data-ssh-monitor-details=""
              className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
            >
              <DisksSection disks={stats.disks} />
              <ProcessesSection
                processes={stats.topProcesses}
                cpuCores={stats.cpuCores}
              />
            </div>
          ) : null}
        </div>
      </div>
      <MaterialScrollEdges namespace="ssh-pane-scroll" />
    </div>
  );
}

function formatUptime(t: ReturnType<typeof useLingui>["t"], seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) {
    return t({
      message: plural(
        {
          days,
        },
        {
          one: `# 天 ${hours} 小时`,
          other: `# 天 ${hours} 小时`,
        },
      ),
    });
  }
  if (hours > 0) {
    return t({
      message: plural(
        {
          hours,
        },
        {
          one: `# 小时 ${minutes} 分钟`,
          other: `# 小时 ${minutes} 分钟`,
        },
      ),
    });
  }
  return t({
    message: plural(
      {
        minutes,
      },
      {
        one: "# 分钟",
        other: "# 分钟",
      },
    ),
  });
}
