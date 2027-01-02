import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { FolderOpen, Info, TriangleAlert } from "lucide-react";
import { type ComponentProps, useEffect } from "react";

import ToggleGroup from "~/components/FixedToggleGroup";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Field as UiField,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { Switch } from "~/components/ui/switch";
import { ToggleGroupItem } from "~/components/ui/toggle-group";
import { PropertyRow } from "~/components/workbench";
import { MaterialInput as Input } from "~/components/workbench/MaterialInput";
import { MaterialScrollEdges } from "~/components/workbench/MaterialScrollEdges";
import { createLanSettingsSchema } from "~/features/lan-transfer/lanTransferForms.schema";
import { firstFormError } from "~/lib/form-errors";
import type {
  LanNetworkAddress,
  LanTransferSettings,
  LanTrustedDevice,
  LanTrustedDeviceInput,
} from "~/types";

import { useLanSettingsScroll } from "./LanTransferMaterial";
import LanTrustedDevices from "./LanTrustedDevices";

interface LanTransferSettingsDialogProps {
  onCloseAutoFocus?: ComponentProps<typeof SheetContent>["onCloseAutoFocus"];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: LanTransferSettings;
  addresses: LanNetworkAddress[];
  trustedDevices: LanTrustedDevice[];
  running: boolean;
  busy: boolean;
  chooseDownloadDir: () => Promise<string | null>;
  addTrustedDevice: (input: LanTrustedDeviceInput) => Promise<boolean>;
  deleteTrustedDevice: (id: string) => void;
  saveSettings: (values: LanTransferSettings) => Promise<boolean>;
}

/**
 * 局域网传输设置抽屉：
 * 右侧滑出 Sheet，按「网络与目录 / 安全与权限 / 传输行为」清晰分区，
 * 固定项使用分段切换与 Switch 开关，消除旧式重弹窗与下拉堆叠。
 */
export default function LanTransferSettingsDialog({
  onCloseAutoFocus,
  open,
  onOpenChange,
  settings,
  addresses,
  trustedDevices,
  running,
  busy,
  chooseDownloadDir,
  addTrustedDevice,
  deleteTrustedDevice,
  saveSettings,
}: LanTransferSettingsDialogProps) {
  const { t } = useLingui();
  const { ref } = useLanSettingsScroll(open);
  const form = useForm({
    defaultValues: settings,
    validators: {
      onSubmit: createLanSettingsSchema(t),
    },
    onSubmit: async ({ value }) => {
      await saveSettings(value);
    },
  });

  useEffect(() => {
    if (!open) return;
    form.reset(settings);
  }, [form, open, settings]);

  async function pickDownloadDir() {
    const selected = await chooseDownloadDir();
    if (selected) form.setFieldValue("downloadDir", selected);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        onCloseAutoFocus={onCloseAutoFocus}
        ref={ref}
        data-lan-settings-panel=""
        materialVariant="panel"
        side="right"
        showCloseButton={false}
        aria-describedby={undefined}
        className="flex w-full max-w-full flex-col gap-0 md:max-w-lg"
      >
        <SheetHeader
          data-lan-panel-fixed=""
          showCloseButton
          className="border-border/80 border-b"
        >
          <SheetTitle>
            <Trans>局域网传输设置</Trans>
          </SheetTitle>
        </SheetHeader>

        <form
          id="lan-settings-form"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4"
        >
          {running ? (
            <div className="bg-muted/50 text-muted-foreground flex items-center gap-2 rounded-lg px-3 py-2 text-xs">
              <Info aria-hidden className="size-3.5 shrink-0" />
              <span>
                <Trans comment="服务运行时受限字段需要停止服务才能改">
                  需停止服务后修改。
                </Trans>
              </span>
            </div>
          ) : null}

          <FieldGroup density="compact">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_6.5rem]">
              <form.Field name="deviceName">
                {(field) => (
                  <UiField>
                    <FieldLabel htmlFor="lan-device-name">
                      <Trans>设备名</Trans>
                    </FieldLabel>
                    <Input
                      id="lan-device-name"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                    />
                  </UiField>
                )}
              </form.Field>

              <form.Field name="port">
                {(field) => {
                  const error = firstFormError(field.state.meta.errors);
                  return (
                    <UiField data-invalid={!!error}>
                      <FieldLabel htmlFor="lan-port">
                        <Trans>端口</Trans>
                      </FieldLabel>
                      <Input
                        id="lan-port"
                        type="number"
                        min={1}
                        max={65535}
                        value={field.state.value}
                        inputMode="numeric"
                        disabled={running}
                        className="font-mono tabular-nums"
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(Number(event.target.value))
                        }
                        aria-invalid={!!error}
                        aria-describedby={error ? "lan-port-error" : undefined}
                      />
                      {error ? (
                        <FieldError id="lan-port-error">{error}</FieldError>
                      ) : null}
                    </UiField>
                  );
                }}
              </form.Field>
            </div>

            <form.Field name="bindHost">
              {(field) => {
                const bindHostUnavailable = Boolean(
                  field.state.value &&
                  !addresses.some(
                    (address) => address.ip === field.state.value,
                  ),
                );
                return (
                  <UiField>
                    <FieldLabel>
                      <Trans>绑定 IP</Trans>
                    </FieldLabel>
                    <Select
                      value={field.state.value || "auto"}
                      onValueChange={(value) =>
                        field.handleChange(value === "auto" ? "" : value)
                      }
                      disabled={running}
                    >
                      <SelectTrigger
                        wrapValue
                        aria-label={t`绑定 IP`}
                        className="w-full"
                      >
                        <SelectValue placeholder={t`自动选择`} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="auto">
                            <Trans>自动选择</Trans>
                          </SelectItem>
                          {bindHostUnavailable ? (
                            <SelectItem value={field.state.value}>
                              {field.state.value} · {t`当前不可用`}
                            </SelectItem>
                          ) : null}
                          {addresses.map((address) => (
                            <SelectItem
                              key={`${address.interfaceName}-${address.ip}`}
                              value={address.ip}
                            >
                              {address.ip} · {address.interfaceName}
                              {address.recommended ? (
                                <Badge variant="secondary" className="ml-1.5">
                                  <Trans>推荐</Trans>
                                </Badge>
                              ) : null}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </UiField>
                );
              }}
            </form.Field>

            <form.Field name="downloadDir">
              {(field) => (
                <UiField>
                  <FieldLabel>
                    <Trans>接收目录</Trans>
                  </FieldLabel>
                  <div className="flex gap-2">
                    <Input
                      aria-label={t`接收目录`}
                      readOnly
                      value={field.state.value}
                      placeholder={t`未选择`}
                      className="min-w-0 flex-1 font-mono text-base md:text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={pickDownloadDir}
                      disabled={running}
                    >
                      <FolderOpen data-icon="inline-start" />
                      <Trans>选择</Trans>
                    </Button>
                  </div>
                </UiField>
              )}
            </form.Field>
          </FieldGroup>

          <div className="border-border/70 border-t pt-4">
            <FieldGroup density="compact">
              <form.Field name="securityMode">
                {(field) => (
                  <UiField>
                    <FieldLabel>
                      <Trans>安全模式</Trans>
                    </FieldLabel>
                    <ToggleGroup
                      aria-label={t`安全模式`}
                      materialSize="md"
                      type="single"
                      value={field.state.value}
                      onValueChange={(value) => {
                        if (!value || running) return;
                        if (
                          value === "code" ||
                          value === "trusted" ||
                          value === "open"
                        ) {
                          field.handleChange(value);
                        }
                      }}
                      variant="outline"
                      disabled={running}
                      className="w-full"
                    >
                      <ToggleGroupItem value="code" className="flex-1">
                        <Trans>确认码</Trans>
                      </ToggleGroupItem>
                      <ToggleGroupItem value="trusted" className="flex-1">
                        <Trans>白名单</Trans>
                      </ToggleGroupItem>
                      <ToggleGroupItem value="open" className="flex-1">
                        <Trans
                          context="LAN security mode"
                          comment="Security mode that allows LAN access without authentication"
                        >
                          开放
                        </Trans>
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </UiField>
                )}
              </form.Field>

              <form.Subscribe selector={(state) => state.values.securityMode}>
                {(securityMode) => (
                  <LanTrustedDevices
                    visible={securityMode === "trusted"}
                    open={open}
                    settings={settings}
                    trustedDevices={trustedDevices}
                    addTrustedDevice={addTrustedDevice}
                    deleteTrustedDevice={deleteTrustedDevice}
                  />
                )}
              </form.Subscribe>

              <form.Subscribe selector={(state) => state.values.securityMode}>
                {(securityMode) =>
                  securityMode === "open" ? (
                    <div
                      role="status"
                      className="border-warning/35 bg-warning/8 text-foreground flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs leading-5"
                    >
                      <TriangleAlert
                        aria-hidden
                        className="text-warning my-[3px] size-3.5 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <strong className="font-medium">
                          <Trans>开放模式会跳过确认码</Trans>
                        </strong>
                        <p className="text-muted-foreground mt-0.5">
                          <Trans>
                            同一局域网内设备可直接访问。仅在可信网络中使用，并配合默认权限限制访问范围。
                          </Trans>
                        </p>
                      </div>
                    </div>
                  ) : null
                }
              </form.Subscribe>

              <form.Field name="defaultPermission">
                {(field) => (
                  <UiField>
                    <FieldLabel>
                      <Trans>默认权限</Trans>
                    </FieldLabel>
                    <ToggleGroup
                      aria-label={t`默认权限`}
                      materialSize="md"
                      type="single"
                      value={field.state.value}
                      onValueChange={(value) => {
                        if (!value || running) return;
                        if (
                          value === "readOnly" ||
                          value === "readWrite" ||
                          value === "uploadOnly"
                        ) {
                          field.handleChange(value);
                        }
                      }}
                      variant="outline"
                      disabled={running}
                      className="w-full"
                    >
                      <ToggleGroupItem value="readOnly" className="flex-1">
                        <Trans>只读</Trans>
                      </ToggleGroupItem>
                      <ToggleGroupItem value="readWrite" className="flex-1">
                        <Trans>读写</Trans>
                      </ToggleGroupItem>
                      <ToggleGroupItem value="uploadOnly" className="flex-1">
                        <Trans>仅上传</Trans>
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </UiField>
                )}
              </form.Field>
            </FieldGroup>
          </div>

          <div className="border-border/70 border-t pt-4">
            <FieldGroup density="compact">
              <form.Field name="maxConcurrentTransfers">
                {(field) => {
                  const error = firstFormError(field.state.meta.errors);
                  return (
                    <UiField data-invalid={!!error}>
                      <FieldLabel htmlFor="lan-max-concurrent">
                        <Trans>同时传输数</Trans>
                      </FieldLabel>
                      <Input
                        id="lan-max-concurrent"
                        type="number"
                        min={1}
                        max={16}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(Number(event.target.value))
                        }
                        disabled={running}
                        className="max-w-[var(--liquid-number-max-width,8rem)] font-mono tabular-nums"
                        aria-invalid={!!error}
                        aria-describedby={
                          error ? "lan-max-concurrent-error" : undefined
                        }
                      />
                      {error ? (
                        <FieldError id="lan-max-concurrent-error">
                          {error}
                        </FieldError>
                      ) : null}
                    </UiField>
                  );
                }}
              </form.Field>

              <form.Field name="autoStart">
                {(field) => (
                  <PropertyRow
                    label={<Trans>应用启动后自动开启服务</Trans>}
                    className="py-1"
                  >
                    <Switch
                      id="lan-auto-start"
                      aria-label={t`应用启动后自动开启服务`}
                      checked={field.state.value}
                      onCheckedChange={(checked) => field.handleChange(checked)}
                    />
                  </PropertyRow>
                )}
              </form.Field>
            </FieldGroup>
          </div>
        </form>

        <SheetFooter
          data-lan-panel-footer=""
          className="border-border/80 flex shrink-0 flex-row justify-end gap-2 border-t px-4 py-3"
        >
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            <Trans>取消</Trans>
          </Button>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                form="lan-settings-form"
                disabled={busy || isSubmitting}
              >
                <Trans>保存</Trans>
              </Button>
            )}
          </form.Subscribe>
        </SheetFooter>
        <MaterialScrollEdges namespace="lan-panel-scroll" bottom />
      </SheetContent>
    </Sheet>
  );
}
