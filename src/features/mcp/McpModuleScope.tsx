import { Trans, useLingui } from "@lingui/react/macro";

import { Switch } from "~/components/ui/switch";
import { SettingsGroup } from "~/features/settings/SettingsEntry";

import type { PresentedModule } from "./catalog-presentation";

export default function McpModuleScope({
  modules,
  enabled,
  disabled,
  onChange,
}: {
  modules: PresentedModule[];
  enabled: string[];
  disabled: boolean;
  onChange: (moduleId: string, enabled: boolean) => void;
}) {
  const { t } = useLingui();
  return (
    <SettingsGroup
      title={<Trans>服务端开放范围</Trans>}
      description={<Trans>关闭后，客户端无法发现或调用该模块的工具。</Trans>}
    >
      {modules.map((module) => {
        const id = `mcp-module-${module.id}`;
        const title = module.title;
        const count = module.tools.length;
        return (
          <div
            key={module.id}
            data-settings-row=""
            data-mcp-module-row=""
            className="flex min-h-12 items-center gap-3 px-3.5 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <label htmlFor={id} className="block text-sm font-medium">
                {title}
              </label>
              <p className="app-description mt-0.5 tabular-nums">
                <Trans comment="MCP 模块开放范围中的工具数量">
                  {count} 个工具
                </Trans>
              </p>
            </div>
            <Switch
              id={id}
              checked={enabled.includes(module.id)}
              disabled={disabled}
              aria-label={t({
                message: `切换 ${title} 开放范围`,
                comment: "MCP 服务端开放范围开关，name 是模块名称",
              })}
              onCheckedChange={(next) => onChange(module.id, next)}
            />
          </div>
        );
      })}
    </SettingsGroup>
  );
}
