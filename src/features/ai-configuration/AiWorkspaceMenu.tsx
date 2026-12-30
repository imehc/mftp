import { Trans, useLingui } from "@lingui/react/macro";
import { Ellipsis, RefreshCw } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

import AiModelMenu from "./AiModelMenu";
import { useAiConfiguration } from "./store";

/** 工作区次要操作与全局模型菜单共用公开快照，不读取密钥。 */
export default function AiWorkspaceMenu() {
  const { t } = useLingui();
  const { refresh, busy, loading } = useAiConfiguration();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t`更多 AI 设置`}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-[calc(100vw-2rem)]">
        <DropdownMenuItem
          disabled={busy || loading}
          onSelect={() => void refresh()}
        >
          <RefreshCw />
          <Trans>刷新 AI 配置</Trans>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <AiModelMenu />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
