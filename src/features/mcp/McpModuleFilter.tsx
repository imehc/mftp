import { Trans, useLingui } from "@lingui/react/macro";

import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

import type { PresentedModule } from "./catalog-presentation";

export default function McpModuleFilter({
  modules,
  value,
  onChange,
  inPanel,
}: {
  modules: PresentedModule[];
  value: string;
  onChange: (value: string) => void;
  inPanel: boolean;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  if (modules.length < 2) return null;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        size={liquid && !inPanel ? "sm" : "default"}
        aria-label={t`筛选 MCP 模块`}
        className={inPanel ? "w-full" : "w-fit max-w-full min-w-36 sm:max-w-52"}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">
          <Trans>全部模块</Trans>
        </SelectItem>
        {modules.map((module) => (
          <SelectItem key={module.id} value={module.id}>
            {module.title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
