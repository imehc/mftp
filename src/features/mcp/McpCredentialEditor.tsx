import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";

import type {
  McpCredential,
  McpCredentialInput,
  ModuleGrant,
} from "~/bindings";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "~/components/ui/field";

import type { PresentedModule } from "./catalog-presentation";
import {
  availableTools,
  changePermission,
  initialGrants,
} from "./credential-permissions";
import McpTextInput from "./McpTextInput";

export default function McpCredentialEditor({
  credential,
  modules,
  enabledModules,
  busy,
  open,
  onSave,
  onCancel,
}: {
  open: boolean;
  credential: McpCredential | null;
  modules: PresentedModule[];
  enabledModules: string[];
  busy: boolean;
  onSave: (input: McpCredentialInput) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const [name, setName] = useState(credential?.name ?? "");
  const [grants, setGrants] = useState<Record<string, ModuleGrant>>(() =>
    initialGrants(credential, modules, enabledModules),
  );
  const valid =
    name.trim().length > 0 && Object.values(grants).some((grant) => grant.read);
  const permissions: {
    key: keyof ModuleGrant;
    label: string;
  }[] = [
    {
      key: "read",
      label: t({
        message: "读取",
        comment: "MCP 模块读取权限，复选框与授权表头共用",
      }),
    },
    {
      key: "write",
      label: t({
        message: "写入",
        comment: "MCP 模块新建和编辑权限，不包含删除，复选框与授权表头共用",
      }),
    },
    {
      key: "delete",
      label: t({
        message: "删除",
        comment: "MCP 模块删除权限，必须单独勾选，复选框与授权表头共用",
      }),
    },
  ];
  const actual = availableTools(modules, grants, enabledModules);
  const toolCount = actual.reduce(
    (total, module) => total + module.tools.length,
    0,
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel();
      }}
    >
      <DialogLayoutContent
        data-settings-mcp-dialog=""
        data-settings-mcp-editor=""
        placement="responsive-page"
        className="md:max-w-xl"
        aria-describedby={undefined}
        showCloseButton={false}
      >
        <DialogLayoutHeader showCloseButton>
          <DialogTitle>{credential ? t`编辑授权` : t`添加授权`}</DialogTitle>
        </DialogLayoutHeader>
        <form
          id="mcp-credential-form"
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid || busy) return;
            const selected = Object.fromEntries(
              Object.entries(grants).filter(([, grant]) => grant.read),
            );
            void onSave({ name: name.trim(), grants: selected });
          }}
        >
          <DialogLayoutBody>
            <fieldset disabled={busy} className="min-w-0">
              <FieldGroup density={liquid ? "default" : "compact"}>
                <Field>
                  <FieldLabel htmlFor="mcp-credential-name">
                    <Trans comment="MCP 授权记录名称，用来区分外部客户端，不是密钥本身">
                      授权名称
                    </Trans>
                  </FieldLabel>
                  <McpTextInput
                    id="mcp-credential-name"
                    autoComplete="off"
                    maxLength={80}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                  />
                </Field>
                <FieldSet>
                  <FieldLegend variant="label">
                    <Trans comment="MCP 授权表与编辑弹窗的权限组标题">
                      权限
                    </Trans>
                  </FieldLegend>
                  <div
                    data-mcp-permission-matrix=""
                    className="border-border/80 divide-border/70 overflow-hidden rounded-lg border"
                  >
                    <table
                      data-mcp-table="permissions"
                      className="w-full text-xs"
                    >
                      <thead>
                        <tr className="bg-muted/35">
                          <th
                            scope="col"
                            className="px-3 py-2 text-left font-medium"
                          >
                            <Trans>模块</Trans>
                          </th>
                          {permissions.map((permission) => (
                            <th
                              key={permission.key}
                              scope="col"
                              className="w-14 px-2 py-2 text-center font-medium"
                            >
                              {permission.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-border/70 divide-y">
                        {modules.map((module) => {
                          const grant = grants[module.id] ?? {
                            read: false,
                            write: false,
                            delete: false,
                          };
                          return (
                            <tr key={module.id}>
                              <td className="px-3 py-2">
                                <span className="font-medium">
                                  {module.title}
                                </span>
                                {!enabledModules.includes(module.id) ? (
                                  <span className="text-muted-foreground ml-1.5 text-[11px]">
                                    <Trans>服务端未开放</Trans>
                                  </span>
                                ) : null}
                              </td>
                              {permissions.map((permission) => (
                                <td
                                  key={permission.key}
                                  className="px-2 py-2 text-center"
                                >
                                  <Checkbox
                                    id={`mcp-grant-${module.id}-${permission.key}`}
                                    checked={grant[permission.key]}
                                    disabled={
                                      busy ||
                                      (permission.key === "write" &&
                                        !grant.read) ||
                                      (permission.key === "delete" &&
                                        !grant.write)
                                    }
                                    aria-label={`${module.title} ${permission.label}`}
                                    onCheckedChange={(next) =>
                                      setGrants((current) => ({
                                        ...current,
                                        [module.id]: changePermission(
                                          current[module.id] ?? {
                                            read: false,
                                            write: false,
                                            delete: false,
                                          },
                                          permission.key,
                                          next === true,
                                        ),
                                      }))
                                    }
                                  />
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <FieldDescription>
                    <Trans>
                      写入需允许读取，删除需允许写入。仅服务端已开放的模块会实际生效。
                    </Trans>
                  </FieldDescription>
                </FieldSet>
                <FieldSet>
                  <FieldLegend variant="label">
                    <Trans>可用工具</Trans>
                    <span className="text-muted-foreground/70 ml-1.5 font-normal tabular-nums">
                      · {toolCount}
                    </span>
                  </FieldLegend>
                  <div
                    data-mcp-available-tools=""
                    className="contents"
                    role={liquid ? "region" : undefined}
                    aria-label={liquid ? t`可用工具` : undefined}
                    tabIndex={liquid ? 0 : undefined}
                  >
                    {actual.length ? (
                      <ul className="text-muted-foreground space-y-1 text-xs">
                        {actual.map((module) => (
                          <li key={module.id}>
                            <span className="text-foreground font-medium">
                              {module.title}
                            </span>
                            <span className="ml-1.5">
                              {module.tools
                                .map((tool) => tool.title)
                                .join("、")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <FieldDescription>
                        <Trans>当前选择没有可用工具。</Trans>
                      </FieldDescription>
                    )}
                  </div>
                </FieldSet>
                {credential ? (
                  <FieldDescription>
                    <Trans>
                      保存后，此客户端的旧请求会失效，未完成的操作会被中断。
                    </Trans>
                  </FieldDescription>
                ) : null}
              </FieldGroup>
            </fieldset>
          </DialogLayoutBody>
          <DialogLayoutFooter surface="plain">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onCancel}
            >
              <Trans>取消</Trans>
            </Button>
            <Button type="submit" disabled={!valid || busy}>
              {credential ? t`保存权限` : t`生成凭据`}
            </Button>
          </DialogLayoutFooter>
        </form>
      </DialogLayoutContent>
    </Dialog>
  );
}
