import { Trans } from "@lingui/react/macro";
import { cn } from "cn";
import { type ReactNode, useId, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  matchByDataKey,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { SurfacePanel } from "~/components/workbench";
import type { MonitorPoint } from "~/features/ssh-sftp/components/monitor/useSystemMonitor";
import { formatBytes } from "~/lib/format";
import { prefersReducedMotion } from "~/lib/motion";

export type SeriesKey = Exclude<keyof MonitorPoint, "t">;

export interface SeriesDef {
  key: SeriesKey;
  /** 承载系列颜色的 CSS 变量（明 / 暗色值设置在面板根上）。 */
  colorVar: string;
  /** 图例 + 提示框标签。 */
  label?: ReactNode;
  /** 图例标签旁的实时数值。 */
  current?: string;
}

/** 百分比图表把坐标轴固定在 0–100；速率图表按 bytes/s 自适应。 */
type Unit = "percent" | "rate";

const formatAxisTime = (t: number) =>
  new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const formatValue = (unit: Unit, value: number) =>
  unit === "percent" ? `${value.toFixed(1)}%` : `${formatBytes(value)}/s`;
const matchMonitorPoint = matchByDataKey("t");

interface TipEntry {
  dataKey?: string | number;
  value?: number | string;
}

function ChartTip({
  active,
  payload,
  label,
  series,
  unit,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TipEntry>;
  label?: number;
  series: SeriesDef[];
  unit: Unit;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div
      data-ssh-monitor-tip=""
      className="border-border/80 bg-popover text-popover-foreground rounded-lg border px-2.5 py-2 text-xs shadow-lg"
    >
      <p className="text-muted-foreground mb-1 font-mono text-[11px] tabular-nums">
        {label != null ? new Date(label).toLocaleTimeString() : ""}
      </p>
      <div className="flex flex-col gap-1">
        {payload.map((entry) => {
          const def = series.find((s) => s.key === entry.dataKey);
          if (!def) return null;
          return (
            <p key={def.key} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{
                  background: `var(${def.colorVar})`,
                }}
              />
              {def.label ? (
                <span className="text-muted-foreground">{def.label}</span>
              ) : null}
              <span className="ml-auto pl-3 font-mono font-medium tabular-nums">
                {formatValue(unit, Number(entry.value ?? 0))}
              </span>
            </p>
          );
        })}
      </div>
    </div>
  );
}

interface TimeSeriesCardProps {
  title: ReactNode;
  icon?: ReactNode;
  /** 标题栏右侧的实时读数（单系列卡片）。 */
  current?: ReactNode;
  series: SeriesDef[];
  points: MonitorPoint[];
  unit: Unit;
  /** 聚焦模式下增加图表高度，便于细看波动。 */
  tall?: boolean;
}

/**
 * 精致时序面积图面板：
 * 使用柔和线性渐变填充、虚线网格与紧凑单行标题图例，避免与顶部 KPI 重复堆砌。
 */
export function TimeSeriesCard({
  title,
  icon,
  current,
  series,
  points,
  unit,
  tall = false,
}: TimeSeriesCardProps) {
  const percent = unit === "percent";
  const gradientPrefix = useId().replace(/:/g, "");
  const [renderedPoints, setRenderedPoints] = useState(0);
  if (renderedPoints < 2 && points.length >= 2)
    setRenderedPoints(points.length);
  const animationActive = renderedPoints >= 2 && !prefersReducedMotion();

  return (
    <SurfacePanel
      variant="inset"
      className="ssh-monitor-chart flex min-w-0 flex-col gap-2.5 p-3.5"
    >
      <div
        data-ssh-monitor-chart-header=""
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <span className="text-foreground flex min-w-0 items-center gap-1.5 text-[13px] font-medium">
          {icon}
          <span className="min-w-0 truncate">{title}</span>
        </span>
        {series.length > 1 ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {series.map((s) => (
              <span key={s.key} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: `var(${s.colorVar})` }}
                />
                <span className="text-muted-foreground">{s.label}</span>
                {s.current ? (
                  <span className="font-mono font-medium tabular-nums">
                    {s.current}
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        ) : current != null ? (
          <span className="text-foreground shrink-0 font-mono text-xs font-medium tabular-nums">
            {current}
          </span>
        ) : null}
      </div>

      <div
        data-ssh-monitor-plot=""
        data-tall={tall || undefined}
        className={cn(tall ? "h-48 md:h-56" : "h-32 md:h-36")}
      >
        {points.length < 2 ? (
          <div className="border-border/60 bg-muted/20 text-muted-foreground flex h-full items-center justify-center rounded-lg border border-dashed text-xs">
            <Trans>等待更多采样点…</Trans>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={points}
              margin={{
                top: 4,
                right: 6,
                bottom: 0,
                left: 0,
              }}
            >
              <defs>
                {series.map((s) => (
                  <linearGradient
                    key={s.key}
                    id={`${gradientPrefix}-${s.key}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor={`var(${s.colorVar})`}
                      stopOpacity={0.24}
                    />
                    <stop
                      offset="100%"
                      stopColor={`var(${s.colorVar})`}
                      stopOpacity={0.01}
                    />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="3 3"
                strokeOpacity={0.75}
              />
              <XAxis
                dataKey="t"
                type="number"
                domain={["dataMin", "dataMax"]}
                tickFormatter={formatAxisTime}
                minTickGap={56}
                tickLine={false}
                axisLine={false}
                tick={{
                  fontSize: 10,
                  fill: "var(--muted-foreground)",
                }}
                height={18}
              />
              <YAxis
                width={percent ? 34 : 52}
                domain={percent ? [0, 100] : [0, "auto"]}
                ticks={percent ? [0, 50, 100] : undefined}
                tickFormatter={(value: number) =>
                  percent ? `${value}%` : formatBytes(value)
                }
                tickLine={false}
                axisLine={false}
                tick={{
                  fontSize: 10,
                  fill: "var(--muted-foreground)",
                }}
              />
              <Tooltip
                content={<ChartTip series={series} unit={unit} />}
                cursor={{
                  stroke: "var(--muted-foreground)",
                  strokeOpacity: 0.35,
                  strokeWidth: 1,
                }}
                isAnimationActive={false}
              />
              {series.map((s) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  stroke={`var(${s.colorVar})`}
                  strokeWidth={1.75}
                  fill={`url(#${gradientPrefix}-${s.key})`}
                  dot={false}
                  activeDot={{
                    r: 3.5,
                    fill: `var(${s.colorVar})`,
                    stroke: "var(--card)",
                    strokeWidth: 2,
                  }}
                  animationDuration={300}
                  animationEasing="ease-out"
                  animationMatchBy={matchMonitorPoint}
                  isAnimationActive={animationActive}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </SurfacePanel>
  );
}
