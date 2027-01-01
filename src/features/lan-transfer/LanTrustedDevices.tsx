import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Field as UiField,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { HairlineList, SurfacePanel } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import { MaterialInput as Input } from "~/components/workbench/MaterialInput";
import { firstFormError } from "~/lib/form-errors";
import { useSettingsStore } from "~/store/settings";
import type {
  LanTransferSettings,
  LanTrustedDevice,
  LanTrustedDeviceInput,
} from "~/types";

import LanConfirmDialog from "./LanConfirmDialog";
import {
  createLanTrustedDeviceSchema,
  type LanTrustedDeviceFormValues,
  lanTrustedDeviceFormValuesToInput,
} from "./lanTransferForms.schema";

const emptyTrustedDeviceFormValues: LanTrustedDeviceFormValues = {
  label: "",
  ip: "",
};

export default function LanTrustedDevices({
  visible,
  open,
  settings,
  trustedDevices,
  addTrustedDevice,
  deleteTrustedDevice,
}: {
  visible: boolean;
  open: boolean;
  settings: LanTransferSettings;
  trustedDevices: LanTrustedDevice[];
  addTrustedDevice: (input: LanTrustedDeviceInput) => Promise<boolean>;
  deleteTrustedDevice: (id: string) => void;
}) {
  const { t } = useLingui();
  const liquidPage = useLiquidPageActive();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [pendingTrusted, setPendingTrusted] = useState<LanTrustedDevice | null>(
    null,
  );
  const pendingLabel = pendingTrusted?.label ?? "";
  const trustedForm = useForm({
    defaultValues: emptyTrustedDeviceFormValues,
    validators: {
      onSubmit: createLanTrustedDeviceSchema(t),
    },
    onSubmit: async ({ value }) => {
      const ok = await addTrustedDevice(
        lanTrustedDeviceFormValuesToInput(value),
      );
      if (ok) trustedForm.reset(emptyTrustedDeviceFormValues);
    },
  });

  useEffect(() => {
    if (open) trustedForm.reset(emptyTrustedDeviceFormValues);
  }, [open, settings, trustedForm]);

  if (!visible) return null;

  return (
    <>
      <SurfacePanel variant="subtle" title={<Trans>白名单</Trans>}>
        <FieldGroup
          data-lan-trusted-form=""
          density="compact"
          className="grid sm:grid-cols-[minmax(0,1fr)_8.75rem_auto] sm:items-start"
        >
          <trustedForm.Field name="label">
            {(field) => (
              <UiField>
                <FieldLabel htmlFor="lan-trusted-label">
                  <Trans>名称</Trans>
                </FieldLabel>
                <Input
                  id="lan-trusted-label"
                  ref={nameInput}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-label={t`名称`}
                  placeholder={t`名称`}
                />
              </UiField>
            )}
          </trustedForm.Field>
          <trustedForm.Field name="ip">
            {(field) => {
              const error = firstFormError(field.state.meta.errors);
              return (
                <UiField data-invalid={!!error}>
                  <FieldLabel htmlFor="lan-trusted-ip">
                    <Trans>IP 地址</Trans>
                  </FieldLabel>
                  <Input
                    id="lan-trusted-ip"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    aria-label={t`IP 地址`}
                    placeholder="192.168.1.10"
                    className="font-mono text-base md:text-xs"
                    aria-invalid={!!error}
                    aria-describedby={
                      error ? "lan-trusted-ip-error" : undefined
                    }
                  />
                  {error ? (
                    <FieldError id="lan-trusted-ip-error">{error}</FieldError>
                  ) : null}
                </UiField>
              );
            }}
          </trustedForm.Field>
          <trustedForm.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="button"
                variant="soft"
                className="sm:self-end"
                onClick={() => void trustedForm.handleSubmit()}
                disabled={isSubmitting}
              >
                <Plus data-icon="inline-start" />
                <Trans>添加</Trans>
              </Button>
            )}
          </trustedForm.Subscribe>
        </FieldGroup>

        <div className="mt-3">
          {trustedDevices.length === 0 ? (
            <p className="text-muted-foreground py-3 text-center text-xs">
              <Trans>暂无白名单</Trans>
            </p>
          ) : (
            <HairlineList>
              {trustedDevices.map((device) => (
                <div
                  key={device.id}
                  data-lan-record=""
                  className="group/trusted flex items-center justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5"
                >
                  <div className="min-w-0">
                    <div
                      data-lan-record-title=""
                      className="truncate text-[13px] font-medium"
                    >
                      {device.label}
                    </div>
                    <div className="text-muted-foreground truncate font-mono text-[11px]">
                      {device.ip}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant={
                      liquidPage ? "destructive" : liquid ? "outline" : "ghost"
                    }
                    size={liquidPage ? "icon-sm" : liquid ? "icon" : "icon-xs"}
                    title={liquidPage ? undefined : t`删除白名单`}
                    aria-label={t`删除白名单`}
                    materialBackdrop={liquidPage ? "scene" : undefined}
                    className={
                      liquidPage
                        ? "shrink-0"
                        : liquid
                          ? "text-muted-foreground hover:text-destructive shrink-0"
                          : "text-muted-foreground hover:text-destructive shrink-0 transition-opacity motion-reduce:transition-none md:opacity-0 md:group-focus-within/trusted:opacity-100 md:group-hover/trusted:opacity-100 pointer-coarse:opacity-100"
                    }
                    onClick={(event) => {
                      removeTrigger.current = event.currentTarget;
                      setPendingTrusted(device);
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </HairlineList>
          )}
        </div>
      </SurfacePanel>

      <LanConfirmDialog
        open={pendingTrusted !== null}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // 删除后原按钮可能已移除，此时回到白名单编辑入口。
          if (removeTrigger.current?.isConnected) removeTrigger.current.focus();
          else nameInput.current?.focus();
        }}
        onOpenChange={(nextOpen) => !nextOpen && setPendingTrusted(null)}
        title={t`删除白名单`}
        description={
          <>
            {t`移除“${pendingLabel}”？`}
            <span className="mt-2 block">
              <Trans>移除后，该设备将不再自动获得访问权限。</Trans>
            </span>
          </>
        }
        confirmLabel={t`删除`}
        onConfirm={() => {
          if (pendingTrusted) void deleteTrustedDevice(pendingTrusted.id);
        }}
      />
    </>
  );
}
