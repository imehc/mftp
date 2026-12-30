import { Trans, useLingui } from "@lingui/react/macro";
import {
  Check,
  Ellipsis,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

import type { McpCredential } from "~/bindings";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { SettingsGroup } from "~/features/settings/SettingsEntry";

import type { PresentedModule } from "./catalog-presentation";
import { ALL_MODULES, summarizePermission } from "./credential-permissions";
import type { CredentialAction } from "./McpCredentialDialogs";

export default function McpCredentialsTable({
  credentials,
  modules,
  disabled,
  available,
  onAdd,
  onEdit,
  onAction,
}: {
  credentials: McpCredential[];
  modules: PresentedModule[];
  disabled: boolean;
  available: boolean;
  onAdd: () => void;
  onEdit: (credential: McpCredential) => void;
  onAction: (action: CredentialAction) => void;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const clientCount = credentials.length;
  const titles = new Map(modules.map((module) => [module.id, module.title]));
  const moduleNames = (credential: McpCredential) =>
    Object.keys(credential.grants)
      .map((id) => (id === ALL_MODULES ? t`全部模块` : (titles.get(id) ?? id)))
      .join("、");

  return (
    <SettingsGroup
      title={
        <span>
          <Trans>客户端授权</Trans>
          <span className="text-muted-foreground/75 ml-2 font-normal tabular-nums">
            <Trans comment="客户端授权总数，不是模块工具数量">
              {clientCount} 个客户端
            </Trans>
          </span>
        </span>
      }
      action={
        <Button
          variant="soft"
          size={liquid ? "lg" : "xs"}
          disabled={disabled || credentials.length >= 16}
          title={credentials.length >= 16 ? t`最多授权 16 个客户端` : undefined}
          onClick={onAdd}
        >
          <Plus data-icon="inline-start" />
          <Trans>添加授权</Trans>
        </Button>
      }
    >
      <Table data-mcp-table="credentials" aria-label={t`MCP 客户端授权列表`}>
        <TableHeader>
          <TableRow className="bg-muted/35 hover:bg-muted/35">
            <TableHead scope="col" className="h-9 px-3.5 text-xs">
              <Trans comment="MCP 授权记录名称，用来区分外部客户端，不是密钥本身">
                授权名称
              </Trans>
            </TableHead>
            <TableHead scope="col" className="h-9 text-xs">
              <Trans>模块</Trans>
            </TableHead>
            <TableHead scope="col" className="h-9 w-14 text-center text-xs">
              <Trans comment="MCP 模块的读取权限，复选框与授权表头共用">
                读取
              </Trans>
            </TableHead>
            <TableHead scope="col" className="h-9 w-14 text-center text-xs">
              <Trans comment="MCP 模块的新建和编辑权限，不包含删除，复选框与授权表头共用">
                写入
              </Trans>
            </TableHead>
            <TableHead scope="col" className="h-9 w-14 text-center text-xs">
              <Trans comment="MCP 模块的删除权限，必须单独勾选，复选框与授权表头共用">
                删除
              </Trans>
            </TableHead>
            <TableHead scope="col" className="h-9 w-14 text-center text-xs">
              <Trans comment="客户端授权表的行操作列">操作</Trans>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {credentials.map((credential) => {
            const name = credential.name;
            const modulesLabel = moduleNames(credential);
            return (
              <TableRow key={credential.id}>
                <TableHead
                  scope="row"
                  className="max-w-40 px-3.5 py-2.5 text-xs font-medium"
                >
                  <span className="block max-w-40 truncate" title={name}>
                    {name}
                  </span>
                </TableHead>
                <TableCell className="max-w-40 py-2.5 text-xs">
                  <span
                    className="text-muted-foreground block max-w-40 truncate"
                    title={modulesLabel}
                  >
                    {modulesLabel || "—"}
                  </span>
                </TableCell>
                {(["read", "write", "delete"] as const).map((key) => {
                  const summary = summarizePermission(credential.grants, key);
                  return (
                    <TableCell key={key} className="py-2.5 text-center">
                      <span
                        role="img"
                        aria-label={
                          summary === "all"
                            ? t({
                                message: "已授权",
                                comment:
                                  "MCP 授权表中勾号的无障碍说明，表示此项权限已开启",
                              })
                            : summary === "some"
                              ? t({
                                  message: "部分模块已授权",
                                  comment:
                                    "MCP 授权表中部分模块拥有此项权限的无障碍说明",
                                })
                              : t({
                                  message: "未授权",
                                  comment:
                                    "MCP 授权表中横线的无障碍说明，表示此项权限未开启",
                                })
                        }
                        className="inline-flex align-middle"
                      >
                        {summary === "all" ? (
                          <Check
                            aria-hidden="true"
                            className="text-primary size-3.5"
                          />
                        ) : (
                          <Minus
                            aria-hidden="true"
                            className={
                              summary === "some"
                                ? "text-muted-foreground size-3.5"
                                : "text-muted-foreground/50 size-3.5"
                            }
                          />
                        )}
                      </span>
                    </TableCell>
                  );
                })}
                <TableCell className="py-2.5 text-center">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        disabled={disabled}
                        aria-label={t({
                          message: `管理授权 ${name}`,
                          comment:
                            "客户端授权表的行菜单名称，name 是客户端授权名称",
                        })}
                      >
                        <Ellipsis />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onEdit(credential)}>
                        <Pencil />
                        <Trans>编辑权限</Trans>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() =>
                          onAction({ kind: "rotate", credential })
                        }
                      >
                        <RefreshCw />
                        <Trans>重新生成凭据</Trans>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          onAction({ kind: "revoke", credential })
                        }
                      >
                        <Trash2 />
                        <Trans>撤销授权</Trans>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
          {!credentials.length ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={6}
                className="text-muted-foreground py-6 text-center text-xs whitespace-normal"
              >
                {available
                  ? t`尚未授权客户端，添加授权后可连接服务。`
                  : t`授权记录暂不可用，请重新读取设置。`}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </SettingsGroup>
  );
}
