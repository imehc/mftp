import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import { LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "~/components/CopyButton";
import { Button } from "~/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { SurfacePanel } from "~/components/workbench";
import { useLiquidPageActive } from "~/components/workbench/LiquidPageScope";
import type { InfoState } from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import {
  entryType,
  formatInfoSize,
  formatInfoTime,
  formatOwner,
  parentPath,
  parseFileMode,
} from "~/features/ssh-sftp/components/sftp/SftpPanel.utils";
import { describeError } from "~/lib/errors";
import { useSettingsStore } from "~/store/settings";

interface FileInfoDialogProps {
  info: InfoState;
  onOpenChange: (open: boolean) => void;
}

/**
 * 远端文件详情检视抽屉：
 * 遵循 DESIGN.md“详情检视优先右侧滑出 Sheet”，支持一键复制路径并统一 SurfacePanel 风格。
 */
export default function FileInfoDialog({
  info,
  onOpenChange,
}: FileInfoDialogProps) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const liquidPage = useLiquidPageActive();

  return (
    <Sheet open={!!info} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        materialVariant="panel"
        showCloseButton={false}
        className={cn(
          "flex w-full max-w-full flex-col gap-0 overflow-hidden",
          liquid ? "md:max-w-lg" : "md:max-w-md",
        )}
      >
        <SheetHeader
          showCloseButton={!liquid}
          className="border-border/80 border-b"
          actions={
            liquid ? (
              <SheetClose asChild>
                <Button
                  variant="outline"
                  materialBackdrop={liquidPage ? "scene" : undefined}
                  size="icon"
                  aria-label={t`关闭`}
                  title={liquidPage ? undefined : t`关闭`}
                >
                  <X />
                </Button>
              </SheetClose>
            ) : null
          }
        >
          <SheetTitle>
            <Trans>文件信息</Trans>
          </SheetTitle>
          <SheetDescription className="truncate font-mono text-xs">
            {info?.details?.name ?? info?.entry.name ?? ""}
          </SheetDescription>
        </SheetHeader>
        <div
          data-slot="sheet-body"
          className="app-scroll-safe-end flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
        >
          {info ? (
            <FileInfoDetails
              entry={info.entry}
              details={info.details}
              loading={info.loading}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FileInfoDetails({ entry, details, loading }: NonNullable<InfoState>) {
  const { t } = useLingui();
  const source = details ?? entry;
  const permissions = parseFileMode(source.mode);

  return (
    <>
      {loading ? (
        <div
          role="status"
          data-slot="inline-notice"
          className="bg-muted/60 text-muted-foreground flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs"
        >
          <LoaderCircle className="size-3.5 motion-safe:animate-spin" />
          <Trans>正在读取最新信息…</Trans>
        </div>
      ) : null}

      <SurfacePanel
        variant="inset"
        title={<Trans>基本信息</Trans>}
        className="shrink-0"
      >
        <dl className="divide-border/70 flex flex-col divide-y text-xs">
          <InfoItem label={t`名称`} value={source.name} />
          <InfoItem label={t`种类`} value={entryType(source)} />
          <InfoItem label={t`大小`} value={formatInfoSize(source)} tabular />
          <InfoItem
            label={t`位置`}
            value={parentPath(source.path)}
            mono
            copyable
          />
          <InfoItem label={t`完整路径`} value={source.path} mono copyable />
          {details ? (
            <InfoItem label={t`所有者`} value={formatOwner(details)} />
          ) : null}
        </dl>
      </SurfacePanel>

      <SurfacePanel
        variant="inset"
        title={<Trans>时间记录</Trans>}
        className="shrink-0"
      >
        <dl className="divide-border/70 flex flex-col divide-y text-xs">
          <InfoItem
            label={t`创建时间`}
            value={formatInfoTime(details?.createdAt)}
            tabular
          />
          <InfoItem
            label={t`修改时间`}
            value={formatInfoTime(source.mtime)}
            tabular
          />
          <InfoItem
            label={t`访问时间`}
            value={formatInfoTime(details?.atime)}
            tabular
          />
        </dl>
      </SurfacePanel>

      {permissions ? (
        <SurfacePanel
          variant="inset"
          title={<Trans>访问权限</Trans>}
          className="shrink-0"
        >
          <PermissionDetails permissions={permissions} />
        </SurfacePanel>
      ) : null}
    </>
  );
}

function PermissionDetails({
  permissions,
}: {
  permissions: NonNullable<ReturnType<typeof parseFileMode>>;
}) {
  const { i18n, t } = useLingui();
  const specialPermissions = [
    permissions.setUserId ? t`设置用户 ID` : null,
    permissions.setGroupId ? t`设置用户组 ID` : null,
    permissions.sticky ? t`粘滞位` : null,
  ].filter((value): value is string => value != null);

  const accessLabel = (bits: number) => {
    switch (bits) {
      case 0:
        return t`无权限`;
      case 1:
        return t`执行`;
      case 2:
        return t`写入`;
      case 3:
        return t`写入、执行`;
      case 4:
        return t`读取`;
      case 5:
        return t`读取、执行`;
      case 6:
        return t`读取、写入`;
      default:
        return t`读取、写入、执行`;
    }
  };

  return (
    <dl className="divide-border/70 flex flex-col divide-y text-xs">
      <InfoItem label={t`所有者`} value={accessLabel(permissions.owner)} />
      <InfoItem label={t`用户组`} value={accessLabel(permissions.group)} />
      <InfoItem label={t`其他用户`} value={accessLabel(permissions.others)} />
      {specialPermissions.length > 0 ? (
        <InfoItem
          label={t`特殊权限`}
          value={specialPermissions.join(
            i18n.locale.startsWith("zh") ? "、" : ", ",
          )}
        />
      ) : null}
      <InfoItem label={t`原始值`} value={permissions.raw} mono />
    </dl>
  );
}

function InfoItem({
  label,
  value,
  mono = false,
  tabular = false,
  copyable = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  tabular?: boolean;
  copyable?: boolean;
}) {
  const { t } = useLingui();
  const liquid = useLiquidPageActive();

  return (
    <div className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-start gap-x-3 py-2 first:pt-0.5 last:pb-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-start justify-between gap-2">
        <span
          className={cn(
            "text-foreground min-w-0 flex-1 wrap-break-word",
            mono && "font-mono break-all",
            tabular && "tabular-nums",
          )}
        >
          {value}
        </span>
        {copyable ? (
          <CopyButton
            variant={liquid ? "outline" : "ghost"}
            materialBackdrop={liquid ? "scene" : undefined}
            size="icon-xs"
            value={value}
            className={
              liquid ? "shrink-0" : "shrink-0 md:size-5 md:[&_svg]:size-3"
            }
            onError={(error) => toast.error(describeError(error, t))}
          />
        ) : null}
      </dd>
    </div>
  );
}
