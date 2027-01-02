import { Trans, useLingui } from "@lingui/react/macro";
import { useRef, useState } from "react";

import { CopyButton } from "~/components/CopyButton";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { Field, FieldLabel } from "~/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { FilterPopover, SearchInput } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { SettingsGroup } from "~/features/settings/SettingsEntry";

import { filterTools, type PresentedModule } from "./catalog-presentation";
import McpModuleFilter from "./McpModuleFilter";

/** MCP 工具目录：扁平单行表头 + 模块分组标题行，仅靠柔和横线区分层级。 */
export default function McpToolsTable({
  modules,
  available,
  onCopyError,
}: {
  modules: PresentedModule[];
  available: boolean;
  onCopyError: (error: unknown) => void;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const liquidPage = useLiquidPageActive();
  const [query, setQuery] = useState("");
  const [moduleId, setModuleId] = useState("all");
  const section = useRef<HTMLDivElement>(null);
  const [visibleHeight, setVisibleHeight] = useState(0);
  const filtered = filterTools(modules, moduleId, query);
  const count = modules.reduce(
    (total, module) => total + module.tools.length,
    0,
  );

  // 目录位于设置页末尾。只保留筛选前可见的高度，避免短结果把触发器向下推。
  function keepVisibleHeight() {
    if (!liquidPage || !section.current) return;
    const { top, height } = section.current.getBoundingClientRect();
    setVisibleHeight(Math.min(height, Math.max(0, window.innerHeight - top)));
  }

  const moduleFilter = (
    <McpModuleFilter
      modules={modules}
      value={moduleId}
      onChange={(id) => {
        keepVisibleHeight();
        setModuleId(id);
      }}
      inPanel={liquidPage}
    />
  );

  return (
    <div
      ref={section}
      className={liquidPage ? "min-w-0" : "contents"}
      style={
        liquidPage && (query || moduleId !== "all")
          ? { minHeight: `min(${visibleHeight}px, 100dvh)` }
          : undefined
      }
    >
      <SettingsGroup
        title={
          <span>
            <Trans>可用工具</Trans>
            <span className="text-muted-foreground/75 ml-2 font-normal tabular-nums">
              {count}
            </span>
          </span>
        }
        action={
          <div
            data-mcp-tool-filters=""
            className="flex flex-wrap items-center gap-1.5"
          >
            {!liquidPage && moduleFilter}
            <div className="w-44 max-w-full">
              <SearchInput
                size={liquid ? "sm" : "default"}
                materialVariant={liquid ? "field" : "control"}
                value={query}
                onValueChange={(value) => {
                  keepVisibleHeight();
                  setQuery(value);
                }}
                aria-label={t`搜索工具名称或调用名称`}
                placeholder={t`搜索`}
              />
            </div>
            {liquidPage && modules.length > 1 && (
              <FilterPopover
                compact
                label={t`筛选 MCP 模块`}
                className="w-60"
                count={Number(moduleId !== "all")}
                onClear={() => setModuleId("all")}
              >
                <Field data-glass-item="">
                  <FieldLabel>
                    <Trans>模块</Trans>
                  </FieldLabel>
                  {moduleFilter}
                </Field>
              </FilterPopover>
            )}
          </div>
        }
      >
        <Table data-mcp-table="tools" aria-label={t`按模块分组的 MCP 工具目录`}>
          <TableHeader>
            <TableRow className="bg-muted/35 hover:bg-muted/35">
              <TableHead scope="col" className="h-9 px-3.5 text-xs">
                <Trans comment="MCP 工具的可读名称，而非协议调用名">名称</Trans>
              </TableHead>
              <TableHead scope="col" className="h-9 text-xs">
                <Trans>调用名称</Trans>
              </TableHead>
              <TableHead
                scope="col"
                className="h-9 w-24 pr-3.5 text-right text-xs"
              >
                <Trans>所需权限</Trans>
              </TableHead>
            </TableRow>
          </TableHeader>
          {filtered.map((module) => (
            <TableBody key={module.id}>
              <TableRow
                data-mcp-module-heading=""
                className="bg-canvas/55 hover:bg-canvas/55 border-t"
              >
                <TableHead
                  colSpan={3}
                  scope="colgroup"
                  className="text-muted-foreground h-7.5 px-3.5 text-[11px] font-medium"
                >
                  <span>{module.title}</span>
                  <span className="text-muted-foreground/70 ml-1.5 font-normal tabular-nums">
                    · {module.tools.length}
                  </span>
                </TableHead>
              </TableRow>
              {module.tools.map((tool) => {
                const name = tool.name;
                return (
                  <TableRow key={name}>
                    <TableCell className="px-3.5 py-2 text-xs font-medium">
                      <span title={tool.description}>{tool.title}</span>
                    </TableCell>
                    <TableCell className="py-2">
                      <div className="flex items-center gap-1">
                        <code className="text-muted-foreground text-xs">
                          {name}
                        </code>
                        <CopyButton
                          variant="ghost"
                          size="icon-xs"
                          value={name}
                          label={t({
                            message: `复制调用名 ${name}`,
                            comment: "复制 MCP 工具协议调用名，name 是工具名",
                          })}
                          onError={onCopyError}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="py-2 pr-3.5 text-right">
                      <span
                        data-mcp-permission=""
                        className="bg-muted/75 text-muted-foreground inline-block rounded px-1.5 py-0.5 text-[11px] font-medium"
                      >
                        {tool.permission === "delete"
                          ? t({
                              message: "删除",
                              comment: "MCP 工具所需的独立删除权限",
                            })
                          : tool.permission === "write"
                            ? t({
                                message: "编辑",
                                comment:
                                  "MCP 工具需要读取、新建和编辑权限，不包含删除",
                              })
                            : t({
                                message: "读取",
                                comment: "MCP 工具仅需要读取权限",
                              })}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          ))}
          {!filtered.length ? (
            <TableBody>
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={3}
                  className="text-muted-foreground py-6 text-center text-xs whitespace-normal"
                >
                  {!available ? (
                    t`工具目录暂不可用，请重新读取设置。`
                  ) : query || moduleId !== "all" ? (
                    <div className="flex items-center justify-center gap-2">
                      <Trans>没有匹配的工具</Trans>
                      <Button
                        variant="soft"
                        size="xs"
                        onClick={() => {
                          setQuery("");
                          setModuleId("all");
                        }}
                      >
                        <Trans>清除筛选</Trans>
                      </Button>
                    </div>
                  ) : (
                    t`尚未注册工具`
                  )}
                </TableCell>
              </TableRow>
            </TableBody>
          ) : null}
        </Table>
      </SettingsGroup>
    </div>
  );
}
