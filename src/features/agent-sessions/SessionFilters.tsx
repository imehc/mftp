import { Trans, useLingui } from "@lingui/react/macro";
import { ListFilter, X } from "lucide-react";

import ToggleGroup from "~/components/FixedToggleGroup";
import { Button } from "~/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { ToggleGroupItem } from "~/components/ui/toggle-group";
import { SearchInput } from "~/components/workbench";
import { useSettingsStore } from "~/store/settings";

import { AgentIcon, availableSessionAgents } from "./agents";
import type { SessionDateRange } from "./date-range";
import { SessionDateFilter } from "./SessionDateFilter";
import type { useAgentSessions } from "./use-agent-sessions";

type Controller = ReturnType<typeof useAgentSessions>;

export function SessionFilters({ controller: c }: { controller: Controller }) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const agents = availableSessionAgents(
    c.snapshot?.sources ?? [],
    c.snapshot?.complete === false,
  );
  const label = t({
    message: "筛选会话",
    comment: "搜索工具栏图标，打开 agent、日期与归档状态筛选面板",
  });
  const activeFilterCount =
    (c.agent !== "all" ? 1 : 0) +
    (c.archive !== "all" ? 1 : 0) +
    (c.range !== "all" ? 1 : 0) +
    (c.sort !== "updated" ? 1 : 0) +
    (c.minBytes !== null ? 1 : 0);

  return (
    <div
      data-agent-filter-controls=""
      className="flex min-w-0 flex-1 items-center gap-1.5"
    >
      <div className="min-w-0 flex-1 md:max-w-80">
        <SearchInput
          size={liquid ? "sm" : "default"}
          materialVariant="field"
          value={c.search}
          onValueChange={c.setSearch}
          maxLength={256}
          aria-label={t({
            message: "搜索对话、项目或 session ID",
            comment: "本机会话全文检索输入框",
          })}
          placeholder={t`搜索对话、项目或 session ID`}
        />
      </div>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant={
              activeFilterCount > 0 ? "soft" : liquid ? "outline" : "ghost"
            }
            size={
              liquid
                ? activeFilterCount > 0
                  ? "default"
                  : "icon"
                : activeFilterCount > 0
                  ? "sm"
                  : "icon-sm"
            }
            aria-label={label}
            title={label}
            className={activeFilterCount > 0 ? "h-8 gap-1.5 px-2.5" : undefined}
          >
            <ListFilter />
            {activeFilterCount > 0 ? (
              <span className="font-mono text-xs tabular-nums">
                {activeFilterCount}
              </span>
            ) : null}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          data-agent-filters-popover=""
          align="end"
          className="app-scroll-safe-end max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-3"
        >
          <FieldGroup data-glass-list="" density="compact">
            <Field data-glass-item="">
              <FieldLabel htmlFor="session-agent-filter">
                <Trans>Agent 分类</Trans>
              </FieldLabel>
              <Select
                value={c.agent}
                onValueChange={(value) => {
                  if (
                    value === "all" ||
                    agents.some((agent) => agent.id === value)
                  )
                    c.setAgent(value as Controller["agent"]);
                }}
              >
                <SelectTrigger
                  id="session-agent-filter"
                  className="w-full"
                  aria-label={t`按 agent 分类`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">
                      <Trans comment="会话来源分类，显示本机已发现的全部 agent 记录">
                        全部 agent
                      </Trans>
                    </SelectItem>
                    {agents.map((agent) => (
                      <SelectItem key={agent.id} value={agent.id}>
                        <AgentIcon agent={agent.id} />
                        {agent.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

            <Field data-glass-item="">
              <FieldLabel>
                <Trans>归档状态</Trans>
              </FieldLabel>
              <ToggleGroup
                type="single"
                value={c.archive}
                onValueChange={(value) => {
                  if (
                    value === "all" ||
                    value === "active" ||
                    value === "archived"
                  ) {
                    c.setArchive(value);
                  }
                }}
                variant="outline"
                size="sm"
                materialSize="md"
                aria-label={t`按归档状态筛选`}
                className="w-full"
              >
                <ToggleGroupItem value="all" className="h-7 flex-1 text-xs">
                  <Trans>全部记录</Trans>
                </ToggleGroupItem>
                <ToggleGroupItem value="active" className="h-7 flex-1 text-xs">
                  <Trans>未归档</Trans>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="archived"
                  className="h-7 flex-1 text-xs"
                >
                  <Trans>已归档</Trans>
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <Field data-glass-item="">
              <FieldLabel>
                <Trans comment="会话列表按最后活动时间或文件占用排序">
                  排序方式
                </Trans>
              </FieldLabel>
              <ToggleGroup
                type="single"
                value={c.sort}
                onValueChange={(value) => {
                  if (value === "updated" || value === "size") {
                    c.setSort(value);
                  }
                }}
                variant="outline"
                size="sm"
                materialSize="md"
                className="w-full"
              >
                <ToggleGroupItem value="updated" className="h-7 flex-1 text-xs">
                  <Trans>最近活动优先</Trans>
                </ToggleGroupItem>
                <ToggleGroupItem value="size" className="h-7 flex-1 text-xs">
                  <Trans>占用最大优先</Trans>
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <div data-glass-item="" className="grid grid-cols-2 gap-2">
              <Field>
                <FieldLabel htmlFor="session-date-filter">
                  <Trans>日期</Trans>
                </FieldLabel>
                <Select
                  value={c.range}
                  onValueChange={(value) =>
                    c.setRange(value as SessionDateRange)
                  }
                >
                  <SelectTrigger
                    id="session-date-filter"
                    className="w-full"
                    aria-label={t`按最后活动日期筛选`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="all">
                        <Trans>全部日期</Trans>
                      </SelectItem>
                      <SelectItem value="today">
                        <Trans>今天</Trans>
                      </SelectItem>
                      <SelectItem value="week">
                        <Trans>最近 7 天</Trans>
                      </SelectItem>
                      <SelectItem value="month">
                        <Trans comment="会话日期筛选，选择任意历史月份">
                          按月份
                        </Trans>
                      </SelectItem>
                      <SelectItem value="custom">
                        <Trans>自定义日期</Trans>
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="session-size-filter">
                  <Trans comment="筛选达到所选文件大小的会话">最小占用</Trans>
                </FieldLabel>
                <Select
                  value={String(c.minBytes ?? 0)}
                  onValueChange={(value) =>
                    c.setMinBytes(Number(value) || null)
                  }
                >
                  <SelectTrigger id="session-size-filter" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="0">
                        <Trans>不限大小</Trans>
                      </SelectItem>
                      {[1, 10, 100].map((size) => (
                        <SelectItem
                          key={size}
                          value={String(size * 1024 * 1024)}
                        >
                          {size} MB
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <SessionDateFilter controller={c} />

            {c.minBytes !== null && (
              <p data-glass-item="" className="app-description">
                <Trans>无法单独计量的共享数据库会话不参与大小筛选。</Trans>
              </p>
            )}
            {c.filtered && (
              <Button
                data-glass-item=""
                variant={liquid ? "outline" : "ghost"}
                size="sm"
                onClick={c.clearFilters}
              >
                <Trans comment="清除面板中的来源、日期、归档条件与搜索词">
                  清除筛选
                </Trans>
              </Button>
            )}
          </FieldGroup>
        </PopoverContent>
      </Popover>

      {c.filtered ? (
        <Button
          variant="ghost"
          size="xs"
          onClick={c.clearFilters}
          className="text-muted-foreground hover:text-foreground hidden shrink-0 sm:inline-flex"
        >
          <X data-icon="inline-start" />
          <Trans>清除筛选</Trans>
        </Button>
      ) : null}
    </div>
  );
}
