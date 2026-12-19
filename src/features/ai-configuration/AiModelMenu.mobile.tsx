import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { Bot, Check } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import { ActionListSheetContent } from "~/components/ui/dialog-layout";
import { DropdownMenuItem } from "~/components/ui/dropdown-menu";
import { InlineErrorBanner } from "~/components/workbench";
import { describeError } from "~/lib/errors";

import { useAiConfiguration } from "./store";

/** 窄屏用独立面板，避免嵌套菜单碰撞后只剩很窄的可用宽度。 */
export default function AiModelMenuMobile() {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const { view, loading, busy, error, refresh, switchModel } =
    useAiConfiguration();
  return (
    <>
      <DropdownMenuItem
        onSelect={(event) => {
          event.preventDefault();
          setOpen(true);
          void refresh();
        }}
      >
        <Bot />
        <Trans>AI 模型</Trans>
      </DropdownMenuItem>
      <Dialog open={open} onOpenChange={setOpen}>
        <ActionListSheetContent
          aria-describedby={undefined}
          header={
            <DialogTitle>
              <Trans>AI 模型</Trans>
            </DialogTitle>
          }
        >
          {loading ? (
            <p
              role="status"
              className="text-muted-foreground px-4 py-2 text-sm"
            >
              <Trans>加载中…</Trans>
            </p>
          ) : null}
          {error ? (
            <div className="px-4 py-2">
              <InlineErrorBanner
                action={
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={loading || busy}
                    onClick={() => void refresh()}
                  >
                    <Trans>重试</Trans>
                  </Button>
                }
              >
                {describeError(error, t)}
              </InlineErrorBanner>
            </div>
          ) : null}
          {view && !view.activeProviderId ? (
            <p className="text-muted-foreground px-4 py-2 text-sm">
              <Trans>未启用服务地址</Trans>
            </p>
          ) : null}
          {view?.providers.map((provider) => (
            <section key={provider.id} className="flex flex-col border-b">
              <h3 className="flex min-w-0 items-center justify-between gap-2 px-4 py-2 text-sm font-medium">
                <span className="truncate">{provider.name}</span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {provider.id === view.activeProviderId ? (
                    <Trans>当前地址</Trans>
                  ) : (
                    <Trans>非当前地址</Trans>
                  )}
                </span>
              </h3>
              {provider.models.map((model) => (
                <Button
                  key={model.id}
                  variant="ghost"
                  density="row"
                  className="justify-between font-normal"
                  disabled={
                    busy ||
                    loading ||
                    !!error ||
                    provider.id !== view.activeProviderId ||
                    provider.requiresAddressRepair
                  }
                  aria-pressed={
                    provider.id === view.activeProviderId &&
                    provider.currentModelId === model.id
                  }
                  onClick={() =>
                    void switchModel({
                      expectedRevision: view.revision,
                      expectedActiveProviderId: provider.id,
                      modelId: model.id,
                    })
                  }
                >
                  <span className="min-w-0">
                    <span className="block truncate">
                      {model.displayName || model.modelId}
                    </span>
                    {model.displayName ? (
                      <span className="text-muted-foreground block truncate text-xs">
                        {model.modelId}
                      </span>
                    ) : null}
                  </span>
                  {provider.id === view.activeProviderId &&
                  provider.currentModelId === model.id ? (
                    <Check />
                  ) : null}
                </Button>
              ))}
            </section>
          ))}
          <div className="px-4 py-2">
            <Button variant="outline" fullWidth asChild>
              <Link
                to="/settings"
                search={{ panel: "ai" }}
                onClick={() => setOpen(false)}
              >
                <Trans>管理 AI 配置</Trans>
              </Link>
            </Button>
          </div>
        </ActionListSheetContent>
      </Dialog>
    </>
  );
}
