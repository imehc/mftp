import "./mcp-material.css";

import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { CircleHelp, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useStore } from "zustand";

import type { McpCredential, McpCredentialInput } from "~/bindings";
import { useLiquidMaterialEffects } from "~/components/liquid-glass/MaterialEffects";
import { ActionGroup, ActionGroupItem } from "~/components/ui/action-group";
import { Button } from "~/components/ui/button";
import { InlineErrorBanner } from "~/components/workbench";
import SettingsScrollArea from "~/features/settings/SettingsScrollArea";
import { describeError } from "~/lib/errors";

import { presentModules } from "./catalog-presentation";
import { connectionConfig } from "./connection-config";
import { createMcpController } from "./mcp-controller";
import {
  type CredentialAction,
  McpCredentialConfirmation,
  McpIssuedDialog,
  McpStopDialog,
} from "./McpCredentialDialogs";
import McpCredentialEditor from "./McpCredentialEditor";
import McpCredentialsTable from "./McpCredentialsTable";
import McpHelpDialog from "./McpHelpDialog";
import McpModuleScope from "./McpModuleScope";
import McpServiceBar from "./McpServiceBar";
import McpToolsTable from "./McpToolsTable";
import { useMcpServiceStatus } from "./status";

export default function McpSettings({
  headerActionsTarget,
}: {
  headerActionsTarget: HTMLElement | null;
}) {
  const { t } = useLingui();
  const liquid = useLiquidMaterialEffects();
  const client = useQueryClient();
  const [controller] = useState(() => createMcpController(undefined, client));
  const state = useStore(controller.store);
  const statusQuery = useMcpServiceStatus();
  const serviceStatus = statusQuery.data ?? null;
  const statusFailed = statusQuery.isError;
  const statusLoading = statusQuery.isPending;
  const { snapshot, modules, loading, busy, issued, readFailed, pending } =
    state;
  const [editor, setEditor] = useState<{
    credential: McpCredential | null;
  } | null>(null);
  const [action, setAction] = useState<
    (CredentialAction & { input?: McpCredentialInput }) | null
  >(null);
  const [help, setHelp] = useState(false);
  const helpButton = useRef<HTMLButtonElement>(null);
  const [stopping, setStopping] = useState(false);
  const notice = useRef(0);
  const toastId = useId();
  const presented = presentModules(modules, t);
  const enabledModules = snapshot?.enabledModules ?? [];
  const endpoint =
    snapshot?.endpoint ?? `http://127.0.0.1:${snapshot?.port ?? 6021}/mcp`;
  const disabled = busy || loading || readFailed || !snapshot;

  useEffect(
    () =>
      controller.store.subscribe((current) => {
        if (!current.error || current.notice <= notice.current) return;
        notice.current = current.notice;
        toast.error(describeError(current.error, t), { id: toastId });
      }),
    [controller, t, toastId],
  );

  useEffect(() => {
    void controller.start();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void controller.refresh();
    }, 5000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") void controller.refresh();
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      controller.close();
      toast.dismiss(toastId);
    };
  }, [controller, toastId]);

  async function saveCredential(input: McpCredentialInput) {
    if (editor?.credential) {
      setAction({ kind: "update", credential: editor.credential, input });
      return false;
    }
    const success = await controller.create(input);
    if (success) setEditor(null);
    return success;
  }

  async function confirm() {
    if (!action) return;
    const { credential, kind } = action;
    const input = { name: credential.name, grants: credential.grants };
    const success =
      kind === "revoke"
        ? await controller.revoke(credential.id)
        : kind === "update" && action.input
          ? await controller.update(credential.id, action.input)
          : await controller.rotate(credential.id, input);
    if (success) {
      setAction(null);
      if (kind === "update") setEditor(null);
    }
  }

  async function start() {
    await controller.startServer();
    void statusQuery.refetch();
  }

  async function stop() {
    const success = await controller.stopServer();
    void statusQuery.refetch();
    if (success) setStopping(false);
  }

  return (
    <SettingsScrollArea bottomInset="scroll">
      {headerActionsTarget
        ? createPortal(
            <ActionGroup
              role={liquid ? "toolbar" : "group"}
              aria-label={t`MCP 服务操作`}
            >
              <ActionGroupItem
                size="icon-sm"
                disabled={busy}
                onClick={() => {
                  void controller.refresh();
                  void statusQuery.refetch();
                }}
                aria-label={
                  readFailed ? t`重新读取 MCP 设置` : t`刷新 MCP 状态`
                }
                title={readFailed ? t`重新读取 MCP 设置` : t`刷新 MCP 状态`}
              >
                <RefreshCw />
              </ActionGroupItem>
              <ActionGroupItem
                ref={helpButton}
                size="icon-sm"
                onClick={() => setHelp(true)}
                aria-label={t`MCP 服务帮助`}
                title={t`MCP 服务帮助`}
              >
                <CircleHelp />
              </ActionGroupItem>
            </ActionGroup>,
            headerActionsTarget,
          )
        : null}
      <div
        data-settings-mcp=""
        className="mx-auto flex w-full max-w-2xl flex-col gap-5"
      >
        {serviceStatus?.state === "error" ? (
          <InlineErrorBanner
            action={
              <Button
                variant="soft"
                size="xs"
                disabled={disabled}
                onClick={() => void start()}
              >
                <Trans>重试启动</Trans>
              </Button>
            }
          >
            {serviceStatus.error
              ? describeError(serviceStatus.error, t)
              : t`状态不可用`}
          </InlineErrorBanner>
        ) : null}
        <McpServiceBar
          snapshot={snapshot}
          status={serviceStatus}
          statusFailed={statusFailed}
          statusLoading={statusLoading}
          busy={busy}
          pending={pending}
          loading={loading}
          readFailed={readFailed}
          onConfigure={controller.configure}
          onStart={() => void start()}
          onStop={() => setStopping(true)}
          config={connectionConfig(endpoint)}
          onCopyError={controller.reportError}
        />
        <McpModuleScope
          modules={presented}
          enabled={enabledModules}
          disabled={disabled}
          onChange={(moduleId, enabled) =>
            void controller.setModuleEnabled(moduleId, enabled)
          }
        />
        <McpCredentialsTable
          credentials={snapshot?.credentials ?? []}
          modules={presented}
          disabled={disabled}
          available={!!snapshot && !readFailed}
          onAdd={() => {
            controller.dismissIssued();
            setEditor({ credential: null });
          }}
          onEdit={(credential) => setEditor({ credential })}
          onAction={setAction}
        />
        <McpToolsTable
          modules={presented}
          available={!!snapshot && !readFailed}
          onCopyError={controller.reportError}
        />
      </div>
      {editor ? (
        <McpCredentialEditor
          key={editor.credential?.id ?? "new"}
          open={!action}
          credential={editor.credential}
          modules={presented}
          enabledModules={enabledModules}
          busy={busy}
          onSave={saveCredential}
          onCancel={() => setEditor(null)}
        />
      ) : null}
      {action ? (
        <McpCredentialConfirmation
          action={action}
          busy={busy}
          onClose={() => setAction(null)}
          onConfirm={() => void confirm()}
        />
      ) : null}
      {issued && !editor && !action ? (
        <McpIssuedDialog
          issued={issued}
          onClose={controller.dismissIssued}
          endpoint={endpoint}
          onError={controller.reportError}
        />
      ) : null}
      {help ? (
        <McpHelpDialog
          onClose={() => setHelp(false)}
          returnFocusRef={helpButton}
        />
      ) : null}
      {stopping ? (
        <McpStopDialog
          busy={busy}
          onClose={() => setStopping(false)}
          onConfirm={() => void stop()}
        />
      ) : null}
    </SettingsScrollArea>
  );
}
