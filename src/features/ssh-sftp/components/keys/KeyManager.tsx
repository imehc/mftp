import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { KeyRound, Lock, Trash2, Upload, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Field as UiField,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { HairlineList, StateView } from "~/components/workbench";
import {
  useLiquidPageActive,
  useLiquidPageScope,
} from "~/components/workbench/LiquidPageScope";
import { MaterialInput as Input } from "~/components/workbench/MaterialInput";
import { MaterialPaintBoundary } from "~/components/workbench/MaterialPaintBoundary";
import {
  createKeyImportSchema,
  emptyKeyImportFormValues,
} from "~/features/ssh-sftp/components/keys/KeyManager.schema";
import { KeyManagerGroup } from "~/features/ssh-sftp/components/keys/KeyManagerGroup";
import KnownHostsList from "~/features/ssh-sftp/components/keys/KnownHostsList";
import { describeError } from "~/lib/errors";
import { baseName, pickFilePathNative } from "~/lib/files";
import { firstFormError } from "~/lib/form-errors";
import { useHostsStore } from "~/store/hosts";
import { useSettingsStore } from "~/store/settings";
import type { SshKey } from "~/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** 抽屉 Portal 独立交接正文首帧，切换页签时保留标题与导航。 */
function KeyManagerTabs({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  const page = useLiquidPageScope();
  const liquidPage = useLiquidPageActive();
  const [tab, setTab] = useState("keys");
  const body = page ? (
    <MaterialPaintBoundary
      generation={tab}
      regionSelector="[data-material-paint-region]"
      shellSelector="[data-slot=tabs-content][data-state=active]"
    >
      {children}
    </MaterialPaintBoundary>
  ) : (
    children
  );
  return (
    <Tabs
      value={tab}
      onValueChange={setTab}
      className="flex min-h-0 flex-1 flex-col gap-0"
    >
      <div
        data-ssh-key-tabs={liquidPage ? "" : undefined}
        className={
          liquidPage
            ? "shrink-0 px-4 py-3"
            : "border-border/80 shrink-0 border-b px-4"
        }
      >
        <TabsList
          aria-label={t`密钥管理`}
          variant={liquidPage ? "default" : "line"}
          size={liquidPage ? "md" : undefined}
          className={liquidPage ? undefined : "h-9"}
        >
          <TabsTrigger value="keys" className="text-xs">
            <Trans>私钥</Trans>
          </TabsTrigger>
          <TabsTrigger value="known-hosts" className="text-xs">
            <Trans>已知主机</Trans>
          </TabsTrigger>
        </TabsList>
      </div>
      {body}
    </Tabs>
  );
}

/**
 * 密钥管理抽屉：
 * 采用右侧滑出 Sheet + 扁平 HairlineList，消除原先多层边框嵌套（卡片套卡片）。
 */
export default function KeyManager({ open, onOpenChange }: Props) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const liquidPage = useLiquidPageActive();
  const keys = useHostsStore((s) => s.keys);
  const importKey = useHostsStore((s) => s.importKey);
  const deleteKey = useHostsStore((s) => s.deleteKey);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SshKey | null>(null);
  const pendingLabel = pendingDelete?.label ?? "";

  const form = useForm({
    defaultValues: emptyKeyImportFormValues,
    validators: {
      onSubmit: createKeyImportSchema(t),
    },
    onSubmit: async ({ value }) => {
      setBusy(true);
      try {
        await importKey(
          value.label.trim(),
          value.sourcePath.trim(),
          value.hasPassphrase,
        );
        const trimValue = value.label.trim();
        toast.success(t`已导入密钥 ${trimValue}`);
        form.reset(emptyKeyImportFormValues);
      } catch (e) {
        toast.error(describeError(e, t));
      } finally {
        setBusy(false);
      }
    },
  });

  async function pickFile() {
    try {
      const selected = await pickFilePathNative({
        title: t`选择私钥文件`,
        filterName: t`私钥文件`,
        extensions: ["*"],
        allowMobile: true,
      });
      if (typeof selected === "string") {
        form.setFieldValue("sourcePath", selected);
        if (!form.getFieldValue("label"))
          form.setFieldValue("label", baseName(selected));
      }
    } catch (error) {
      toast.error(describeError(error, t));
    }
  }

  async function remove(id: string, name: string) {
    try {
      await deleteKey(id);
      toast.success(t`已删除 ${name}`);
    } catch (e) {
      toast.error(describeError(e, t));
    }
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          materialVariant="panel"
          data-ssh-panel=""
          data-ssh-key-manager={liquidPage ? "" : undefined}
          side="right"
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex w-full max-w-full flex-col gap-0 max-md:h-[78dvh] md:max-w-md"
        >
          <SheetHeader
            showCloseButton={!liquidPage}
            className="border-border/80 border-b"
            actions={
              liquidPage ? (
                <SheetClose asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    materialBackdrop="scene"
                    aria-label={t`关闭`}
                  >
                    <X aria-hidden />
                  </Button>
                </SheetClose>
              ) : undefined
            }
          >
            <SheetTitle>
              <Trans>密钥管理</Trans>
            </SheetTitle>
          </SheetHeader>

          <KeyManagerTabs>
            <TabsContent
              value="keys"
              data-material-paint-region={liquidPage ? "" : undefined}
              className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4"
            >
              <KeyManagerGroup
                variant="inset"
                title={
                  keys.length > 0 ? (
                    <Plural
                      value={{ importedKeyCount: keys.length }}
                      one="已导入 # 个密钥"
                      other="已导入 # 个密钥"
                    />
                  ) : (
                    <Trans>已导入密钥</Trans>
                  )
                }
              >
                {keys.length === 0 ? (
                  <StateView
                    kind="empty"
                    className="py-6"
                    icon={<KeyRound className="size-4" />}
                    title={<Trans>暂无密钥</Trans>}
                    description={<Trans>在下方选择本机私钥文件导入</Trans>}
                  />
                ) : (
                  <HairlineList>
                    {keys.map((k) => (
                      <div
                        key={k.id}
                        data-ssh-key-row={liquidPage ? "" : undefined}
                        className="group/key flex items-center gap-2.5 py-2 first:pt-0.5 last:pb-0.5"
                      >
                        <span className="bg-muted/70 text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-md">
                          <KeyRound aria-hidden className="size-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium">
                            {k.label}
                          </p>
                          <p className="text-muted-foreground mt-0.5 flex items-center gap-1 text-[11px]">
                            {k.hasPassphrase ? (
                              <>
                                <Lock aria-hidden className="size-3 shrink-0" />
                                <Trans>口令保护</Trans>
                              </>
                            ) : (
                              <Trans>无口令</Trans>
                            )}
                          </p>
                        </div>
                        <Button
                          variant={liquidPage ? "destructive" : "ghost"}
                          size={liquidPage ? "icon-sm" : "icon-xs"}
                          materialBackdrop={liquidPage ? "scene" : undefined}
                          aria-label={t`删除`}
                          className={
                            liquidPage
                              ? "shrink-0"
                              : "text-muted-foreground hover:text-destructive shrink-0 transition-opacity motion-reduce:transition-none md:opacity-0 md:group-focus-within/key:opacity-100 md:group-hover/key:opacity-100 pointer-coarse:opacity-100"
                          }
                          onClick={() => setPendingDelete(k)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                  </HairlineList>
                )}
              </KeyManagerGroup>

              <KeyManagerGroup title={<Trans>导入密钥</Trans>}>
                <form
                  autoComplete="off"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void form.handleSubmit();
                  }}
                >
                  <FieldGroup>
                    <form.Field name="sourcePath">
                      {(field) => {
                        const error = firstFormError(field.state.meta.errors);
                        return (
                          <UiField data-invalid={!!error}>
                            <FieldLabel htmlFor="key-source-path">
                              <Trans>私钥文件</Trans>
                            </FieldLabel>
                            <div className="flex gap-2">
                              <Input
                                id="key-source-path"
                                readOnly
                                value={field.state.value}
                                placeholder={t`未选择`}
                                className="min-w-0 flex-1 font-mono text-base md:text-xs"
                                aria-invalid={!!error}
                                aria-describedby={
                                  error ? "key-source-path-error" : undefined
                                }
                              />
                              <Button
                                type="button"
                                variant="outline"
                                materialBackdrop={
                                  liquidPage ? "scene" : undefined
                                }
                                onClick={pickFile}
                              >
                                <Upload data-icon="inline-start" />
                                <Trans>选择</Trans>
                              </Button>
                            </div>
                            {error ? (
                              <FieldError id="key-source-path-error">
                                {error}
                              </FieldError>
                            ) : null}
                          </UiField>
                        );
                      }}
                    </form.Field>

                    <form.Field name="label">
                      {(field) => {
                        const error = firstFormError(field.state.meta.errors);
                        return (
                          <UiField data-invalid={!!error}>
                            <FieldLabel htmlFor="key-label">
                              <Trans>名称</Trans>
                            </FieldLabel>
                            <Input
                              id="key-label"
                              value={field.state.value}
                              onBlur={field.handleBlur}
                              onChange={(e) =>
                                field.handleChange(e.target.value)
                              }
                              placeholder="id_ed25519"
                              aria-invalid={!!error}
                              aria-describedby={
                                error ? "key-label-error" : undefined
                              }
                            />
                            {error ? (
                              <FieldError id="key-label-error">
                                {error}
                              </FieldError>
                            ) : null}
                          </UiField>
                        );
                      }}
                    </form.Field>

                    <form.Field name="hasPassphrase">
                      {(field) => (
                        <UiField orientation="horizontal">
                          <Checkbox
                            id="key-has-passphrase"
                            checked={field.state.value}
                            onCheckedChange={(checked) =>
                              field.handleChange(checked === true)
                            }
                          />
                          <FieldLabel htmlFor="key-has-passphrase">
                            <Trans comment="导入密钥表单：勾选表示该私钥需要口令">
                              该私钥有口令
                            </Trans>
                          </FieldLabel>
                        </UiField>
                      )}
                    </form.Field>

                    <Button
                      type="submit"
                      variant="soft"
                      materialBackdrop={liquidPage ? "scene" : undefined}
                      fullWidth
                      disabled={busy}
                    >
                      {busy ? t`导入中…` : t`导入密钥`}
                    </Button>
                  </FieldGroup>
                </form>
              </KeyManagerGroup>
            </TabsContent>

            <TabsContent
              value="known-hosts"
              data-material-paint-region={liquidPage ? "" : undefined}
              className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
            >
              <KnownHostsList enabled={open} />
            </TabsContent>
          </KeyManagerTabs>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(nextOpen) => !nextOpen && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>删除密钥</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t`删除密钥“${pendingLabel}”？使用该密钥的主机将无法连接，需重新导入。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>取消</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant={liquid ? "default" : "destructive"}
              onClick={() => {
                if (pendingDelete) {
                  void remove(pendingDelete.id, pendingDelete.label);
                }
              }}
            >
              <Trans>删除</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
