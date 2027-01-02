import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";

import CandidateInput from "~/components/CandidateInput";
import { AnimatedHeight } from "~/components/motion";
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { InputGroup, InputGroupInput } from "~/components/ui/input-group";
import { PasswordInput } from "~/components/ui/password-input";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { AiProtocolField } from "./AiProtocolField";
import { useAiEditor } from "./hooks/use-ai-editor";
import { useAiConfiguration } from "./store";
import type { AiEditorTarget } from "./types";

export default function AiEditorDialog({
  target,
  onClose,
  onSaved,
  onLocate,
}: {
  target: AiEditorTarget;
  onClose: () => void;
  onSaved: () => void;
  onLocate: (target: AiEditorTarget) => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const view = useAiConfiguration((state) => state.view)!;
  const busy = useAiConfiguration((state) => state.busy);
  const { bindSecret, ...form } = useAiEditor(target, onSaved);
  const [discard, setDiscard] = useState(false);
  const [locating, setLocating] = useState(false);
  const [mobileTab, setMobileTab] = useState<"endpoint" | "credentials">(
    "endpoint",
  );
  const creating = target.kind === "provider" && !target.provider;
  const useMobileTabs = !desktop && creating;
  const title =
    target.kind === "provider"
      ? creating
        ? t`添加地址`
        : t`编辑地址`
      : target.kind === "key"
        ? target.item
          ? t`编辑密钥`
          : t`添加密钥`
        : target.item
          ? t`编辑模型`
          : t`添加模型`;

  function close() {
    setLocating(false);
    if (!busy) {
      if (form.dirty) setDiscard(true);
      else onClose();
    }
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogLayoutContent
          placement="responsive-sheet"
          className="md:max-w-lg [[data-material=liquid]_&]:md:max-w-md"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>{title}</DialogTitle>
          </DialogLayoutHeader>
          <DialogLayoutBody className="overflow-x-hidden">
            {useMobileTabs ? (
              <Tabs
                value={mobileTab}
                onValueChange={(value) => {
                  if (value === "endpoint" || value === "credentials")
                    setMobileTab(value);
                }}
                className="mb-3 gap-0"
              >
                <TabsList
                  aria-label={t`服务配置`}
                  size="lg"
                  className="grid w-full grid-cols-2"
                >
                  <TabsTrigger value="endpoint">
                    <Trans>服务地址</Trans>
                  </TabsTrigger>
                  <TabsTrigger value="credentials">
                    <Trans>密钥</Trans>
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            ) : null}
            <form
              id="ai-editor"
              noValidate={useMobileTabs}
              onSubmit={(event) => {
                event.preventDefault();
                if (useMobileTabs) {
                  if (!form.name.trim() || !form.baseUrl.trim()) {
                    setMobileTab("endpoint");
                  } else {
                    const secretEl =
                      event.currentTarget.querySelector<HTMLInputElement>(
                        "#ai-key-secret",
                      );
                    if (
                      !form.label.trim() ||
                      !form.model.trim() ||
                      !secretEl?.value.trim()
                    ) {
                      setMobileTab("credentials");
                    }
                  }
                }
                void form.save();
              }}
              className="p-1"
            >
              <fieldset disabled={busy} className="min-w-0">
                <AnimatedHeight
                  transitionKey={useMobileTabs ? mobileTab : target.kind}
                  innerClassName={useMobileTabs ? "min-h-64" : undefined}
                >
                  <FieldGroup density="compact">
                    {target.kind === "provider" ? (
                      <div
                        data-ai-tab="endpoint"
                        hidden={useMobileTabs && mobileTab !== "endpoint"}
                        className="flex flex-col gap-3"
                      >
                        {creating ? (
                          <div className="flex flex-wrap items-center gap-1.5 [[data-material=liquid]_&]:gap-2">
                            <span className="text-muted-foreground text-xs [[data-material=liquid]_&]:w-full">
                              <Trans>快速预设</Trans>
                            </span>
                            {(
                              [
                                {
                                  name: "Anthropic",
                                  protocol: "anthropicMessages",
                                  url: "https://api.anthropic.com",
                                },
                                {
                                  name: "OpenAI",
                                  protocol: "responses",
                                  url: "https://api.openai.com/v1",
                                },
                                {
                                  name: "DeepSeek",
                                  protocol: "chatCompletions",
                                  url: "https://api.deepseek.com/v1",
                                },
                                {
                                  name: "Ollama",
                                  protocol: "chatCompletions",
                                  url: "http://127.0.0.1:11434/v1",
                                },
                              ] as const
                            ).map((preset) => (
                              <Button
                                key={preset.name}
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => {
                                  form.setName(preset.name);
                                  form.setProtocol(preset.protocol);
                                  form.setBaseUrl(preset.url);
                                  form.setAddressConfirmed(false);
                                }}
                              >
                                {preset.name}
                              </Button>
                            ))}
                          </div>
                        ) : null}
                        <Field>
                          <FieldLabel htmlFor="ai-name">
                            <Trans>名称</Trans>
                          </FieldLabel>
                          <InputGroup className="bg-muted/40">
                            <InputGroupInput
                              id="ai-name"
                              value={form.name}
                              onChange={(e) => form.setName(e.target.value)}
                              required
                              maxLength={80}
                              autoFocus={desktop}
                            />
                          </InputGroup>
                        </Field>
                        <AiProtocolField
                          value={form.protocol}
                          onChange={form.setProtocol}
                          disabled={busy}
                        />
                        <Field>
                          <FieldLabel htmlFor="ai-url">
                            <Trans>服务地址</Trans>
                          </FieldLabel>
                          <InputGroup className="bg-muted/40">
                            <InputGroupInput
                              id="ai-url"
                              type="url"
                              value={form.baseUrl}
                              onChange={(e) => {
                                form.setBaseUrl(e.target.value);
                                form.setAddressConfirmed(false);
                              }}
                              required
                              autoCapitalize="none"
                              spellCheck={false}
                            />
                          </InputGroup>
                        </Field>
                        {form.addressChanged ? (
                          <Field orientation="horizontal">
                            <Checkbox
                              id="ai-address-confirm"
                              className="[[data-material=liquid]_&]:size-4.5"
                              checked={form.addressConfirmed}
                              onCheckedChange={(value) =>
                                form.setAddressConfirmed(value === true)
                              }
                            />
                            <FieldLabel htmlFor="ai-address-confirm">
                              <Trans>
                                我确认将密钥和生成请求发送到新的服务地址。
                              </Trans>
                            </FieldLabel>
                          </Field>
                        ) : null}
                      </div>
                    ) : null}
                    {creating ||
                    target.kind === "key" ||
                    target.kind === "model" ? (
                      <div
                        data-ai-tab="credentials"
                        hidden={useMobileTabs && mobileTab !== "credentials"}
                        className="flex flex-col gap-3"
                      >
                        {creating || target.kind === "key" ? (
                          <>
                            <Field>
                              <FieldLabel htmlFor="ai-key-label">
                                <Trans comment="AI 密钥的可复用名称，不是密钥值">
                                  标签
                                </Trans>
                              </FieldLabel>
                              <CandidateInput
                                id="ai-key-label"
                                candidates={view.labelCandidates}
                                value={form.label}
                                onChange={form.setLabel}
                                disabled={busy}
                                maxLength={80}
                              />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor="ai-key-secret">
                                <Trans>密钥值</Trans>
                              </FieldLabel>
                              <PasswordInput
                                ref={bindSecret}
                                id="ai-key-secret"
                                autoComplete="new-password"
                                autoCapitalize="none"
                                spellCheck={false}
                                onChange={(e) =>
                                  form.setKeyDirty(!!e.target.value)
                                }
                                required={
                                  creating ||
                                  (target.kind === "key" && !target.item)
                                }
                                placeholder={
                                  target.kind === "key" && target.item
                                    ? t`留空则保留现有密钥`
                                    : t`输入 API Key`
                                }
                              />
                              <FieldDescription>
                                <Trans>
                                  已保存的密钥不会回显，只能输入新值覆盖。
                                </Trans>
                              </FieldDescription>
                            </Field>
                          </>
                        ) : null}
                        {creating || target.kind === "model" ? (
                          <Field>
                            <FieldLabel htmlFor="ai-model-id">
                              <Trans>模型</Trans>
                            </FieldLabel>
                            <CandidateInput
                              id="ai-model-id"
                              candidates={view.modelCandidates}
                              value={form.model}
                              onChange={form.setModel}
                              disabled={busy}
                              maxLength={256}
                            />
                          </Field>
                        ) : null}
                        {target.kind === "model" ? (
                          <Field>
                            <FieldLabel htmlFor="ai-display-name">
                              <Trans>显示名称（可选）</Trans>
                            </FieldLabel>
                            <InputGroup className="bg-muted/40">
                              <InputGroupInput
                                id="ai-display-name"
                                value={form.displayName}
                                onChange={(e) =>
                                  form.setDisplayName(e.target.value)
                                }
                                maxLength={80}
                              />
                            </InputGroup>
                          </Field>
                        ) : null}
                      </div>
                    ) : null}
                    {form.existing ? (
                      <Field>
                        <FieldDescription role="status">
                          <Trans comment="AI 服务地址下已有同名标签或模型">
                            已存在相同的标签或模型。
                          </Trans>
                        </FieldDescription>
                        <Button
                          type="button"
                          variant="outline"
                          fullWidth
                          onClick={() => {
                            if (form.dirty) {
                              setLocating(true);
                              setDiscard(true);
                            } else if (form.existing) onLocate(form.existing);
                          }}
                        >
                          <Trans comment="打开当前 AI 服务地址中已存在的密钥或模型编辑表单，不启用该项">
                            打开已有项
                          </Trans>
                        </Button>
                      </Field>
                    ) : null}
                    {form.error ? (
                      <FieldError role="alert">
                        {typeof form.error === "string"
                          ? form.error
                          : describeError(form.error, t)}
                      </FieldError>
                    ) : null}
                    {form.stale ? (
                      <Field>
                        <FieldDescription>
                          <Trans>
                            配置已更新，草稿已保留。请核对最新配置后再保存。
                          </Trans>
                        </FieldDescription>
                        <Button
                          type="button"
                          variant="outline"
                          fullWidth
                          onClick={form.rebase}
                        >
                          <Trans>使用最新版本继续编辑</Trans>
                        </Button>
                      </Field>
                    ) : null}
                  </FieldGroup>
                </AnimatedHeight>
              </fieldset>
            </form>
          </DialogLayoutBody>
          <DialogLayoutFooter>
            <Button variant="outline" disabled={busy} onClick={close}>
              <Trans>取消</Trans>
            </Button>
            <Button
              type="submit"
              form="ai-editor"
              disabled={busy || form.stale || !!form.existing}
            >
              {busy ? <Trans>正在保存</Trans> : <Trans>保存</Trans>}
            </Button>
          </DialogLayoutFooter>
        </DialogLayoutContent>
      </Dialog>
      <AlertDialog open={discard} onOpenChange={setDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>放弃未保存的修改？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>本次输入的内容将被清除。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>继续编辑</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (locating) {
                  if (form.existing) onLocate(form.existing);
                  setLocating(false);
                } else onClose();
              }}
            >
              <Trans>放弃修改</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
