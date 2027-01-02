import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { CheckCircle2, RefreshCw, ShieldAlert, ShieldOff } from "lucide-react";
import { z } from "zod";

import { Button } from "~/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { HairlineList } from "~/components/workbench";
import { lanPermissionLabel } from "~/features/lan-transfer/labels";
import { formatRelativeTime } from "~/features/lan-transfer/relative-time";
import { useSettingsStore } from "~/store/settings";
import type { LanAuthRequest } from "~/types";

interface Props {
  requests: LanAuthRequest[];
  refreshing: boolean;
  refresh: () => void;
  approve: (id: string, permission: string) => void;
  reject: (id: string) => void;
}

const permissionFormSchema = z.object({
  permission: z.enum(["readOnly", "readWrite", "uploadOnly"]),
});

function LanAuthRequestPermissionForm({
  request,
  approve,
}: {
  request: LanAuthRequest;
  approve: (id: string, permission: string) => void;
}) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const form = useForm({
    defaultValues: {
      permission: "readWrite",
    },
    validators: {
      onSubmit: permissionFormSchema,
    },
    onSubmit: ({ value }) => {
      approve(request.id, value.permission);
    },
  });

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <form.Field name="permission">
        {(field) => (
          <Tabs
            value={field.state.value}
            onValueChange={(value) => {
              if (
                value === "readOnly" ||
                value === "readWrite" ||
                value === "uploadOnly"
              ) {
                field.handleChange(value);
              }
            }}
            className="gap-0"
          >
            <TabsList
              aria-label={t`访问权限`}
              size={liquid ? "sm" : undefined}
              className={liquid ? undefined : "h-7.5 p-0.5"}
            >
              <TabsTrigger value="readOnly" className="px-2 text-xs">
                <Trans>只读</Trans>
              </TabsTrigger>
              <TabsTrigger value="readWrite" className="px-2 text-xs">
                <Trans>读写</Trans>
              </TabsTrigger>
              <TabsTrigger value="uploadOnly" className="px-2 text-xs">
                <Trans>仅上传</Trans>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </form.Field>
      <Button variant="soft" size="xs" onClick={() => void form.handleSubmit()}>
        <CheckCircle2 data-icon="inline-start" />
        <Trans>允许</Trans>
      </Button>
    </div>
  );
}

export default function LanPendingAuthRequestsPanel({
  requests,
  refreshing,
  refresh,
  approve,
  reject,
}: Props) {
  const { t } = useLingui();
  const liquid = useSettingsStore((state) => state.material === "liquid");
  const sorted = [...requests].sort((a, b) => b.requestedAt - a.requestedAt);

  return (
    <section
      aria-label={t`待授权请求`}
      data-lan-auth-panel=""
      className="border-warning/35 bg-warning/8 flex flex-col rounded-xl border p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <ShieldAlert aria-hidden className="text-warning size-4 shrink-0" />
          <h2 className="text-foreground truncate text-xs font-semibold tracking-wide">
            <Trans>待授权请求</Trans>
          </h2>
          <span className="bg-warning/20 text-warning rounded-full px-1.5 py-0.25 font-mono text-[11px] font-medium tabular-nums">
            {requests.length}
          </span>
        </div>
        <Button
          variant={liquid ? "outline" : "ghost"}
          size={liquid ? "icon" : "icon-xs"}
          title={t`刷新`}
          aria-label={t`刷新`}
          onClick={refresh}
          disabled={refreshing}
        >
          <RefreshCw
            className={refreshing ? "motion-safe:animate-spin" : undefined}
            aria-hidden
          />
        </Button>
      </div>

      <HairlineList className="divide-warning/20">
        {sorted.map((request) => (
          <div
            key={request.id}
            className="flex flex-col gap-2 py-2.5 first:pt-0.5 last:pb-0.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[13px] font-medium">
                    {request.deviceName}
                  </span>
                  <span className="bg-background/80 text-muted-foreground shrink-0 rounded px-1.5 py-0.25 text-[11px]">
                    {lanPermissionLabel(request.accessType)}
                  </span>
                </div>
                <div className="text-muted-foreground mt-0.5 truncate font-mono text-[11px]">
                  {request.ip} · {formatRelativeTime(request.requestedAt)}
                </div>
              </div>
              <Button
                variant={liquid ? "outline" : "ghost"}
                size={liquid ? "icon" : "icon-xs"}
                title={t`拒绝访问`}
                aria-label={t`拒绝访问`}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => void reject(request.id)}
              >
                <ShieldOff />
              </Button>
            </div>
            <LanAuthRequestPermissionForm request={request} approve={approve} />
          </div>
        ))}
      </HairlineList>
    </section>
  );
}
