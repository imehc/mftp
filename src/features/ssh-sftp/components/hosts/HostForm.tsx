import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { cn } from "cn";
import {
  ChevronRight,
  CircleCheck,
  KeyRound,
  LoaderCircle,
  PlugZap,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { AnimatedHeight, CollapsibleMotion } from "~/components/motion";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Field as UiField,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { PasswordInput } from "~/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { InlineErrorBanner } from "~/components/workbench";
import {
  createHostFormSchema,
  hostFormValuesToInput,
  hostToFormValues,
} from "~/features/ssh-sftp/components/hosts/HostForm.schema";
import HostKeyPrompt from "~/features/ssh-sftp/components/hosts/HostKeyPrompt";
import { useHostTestConnection } from "~/features/ssh-sftp/components/hosts/use-host-test";
import KeyManager from "~/features/ssh-sftp/components/keys/KeyManager";
import { describeError } from "~/lib/errors";
import { firstFormError } from "~/lib/form-errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";
import { useHostsStore } from "~/store/hosts";
import type { Host } from "~/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 要编辑的已有主机；为 null 表示新建。 */
  host: Host | null;
}

export default function HostForm({ open, onOpenChange, host }: Props) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const keys = useHostsStore((s) => s.keys);
  const createHost = useHostsStore((s) => s.createHost);
  const updateHost = useHostsStore((s) => s.updateHost);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [keyManagerOpen, setKeyManagerOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(host?.defaultPath));
  // 口令不进入表单状态与保存载荷，只在测试连接时读取。
  const passphraseRef = useRef<HTMLInputElement>(null);
  const form = useForm({
    defaultValues: hostToFormValues(null),
    validators: {
      onSubmit: createHostFormSchema(t),
    },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        const payload = hostFormValuesToInput(value);
        if (host) await updateHost(host.id, payload);
        else await createHost(payload);
        onOpenChange(false);
      } catch (e) {
        setSubmitError(describeError(e, t));
      }
    },
  });
  const {
    isTesting,
    testFeedback,
    hostKeyChallenge,
    trustingHostKey,
    resetTestState,
    testConnection,
    trustAndRetest,
    cancelHostKey,
  } = useHostTestConnection(keys, passphraseRef, () => form.state.values);

  const resetFormOnOpen = useEffectEvent(() => {
    form.reset(hostToFormValues(host), { keepDefaultValues: true });
    if (passphraseRef.current) passphraseRef.current.value = "";
    setSubmitError(null);
    setAdvancedOpen(Boolean(host?.defaultPath));
    resetTestState();
  });
  const invalidateTest = useEffectEvent(resetTestState);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) resetFormOnOpen();
    });
    return () => {
      cancelled = true;
      invalidateTest();
    };
  }, [host, open]);

  useEffect(() => {
    // 失焦和校验状态更新不改变输入，也不应清除测试结果。
    let values = form.state.values;
    const subscription = form.store.subscribe(() => {
      const next = form.state.values;
      if (values === next) return;
      values = next;
      invalidateTest();
    });
    return () => subscription.unsubscribe();
  }, [form]);

  function handleOpenChange(next: boolean) {
    if (!next) {
      resetTestState();
      if (passphraseRef.current) passphraseRef.current.value = "";
    }
    onOpenChange(next);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogLayoutContent
          placement="responsive-sheet"
          className="md:max-w-lg"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>{host ? t`编辑主机` : t`新建主机`}</DialogTitle>
          </DialogLayoutHeader>

          <DialogLayoutBody className="pr-1">
            <form
              id="ssh-host-form"
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
              }}
              className="flex flex-col gap-4"
            >
              <FieldGroup>
                <form.Field name="label">
                  {(field) => {
                    const error = firstFormError(field.state.meta.errors);
                    return (
                      <UiField data-invalid={!!error}>
                        <FieldLabel htmlFor="host-label">
                          <Trans>名称</Trans>
                        </FieldLabel>
                        <Input
                          id="host-label"
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          placeholder={t`例如：生产环境 API`}
                          autoCapitalize="off"
                          autoCorrect="off"
                          autoComplete="off"
                          spellCheck={false}
                          aria-invalid={!!error}
                          aria-describedby={
                            error ? "host-label-error" : undefined
                          }
                        />
                        {error ? (
                          <FieldError id="host-label-error">{error}</FieldError>
                        ) : null}
                      </UiField>
                    );
                  }}
                </form.Field>

                <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3 md:grid-cols-[1fr_6.25rem]">
                  <form.Field name="host">
                    {(field) => {
                      const error = firstFormError(field.state.meta.errors);
                      return (
                        <UiField data-invalid={!!error}>
                          <FieldLabel htmlFor="host-addr">
                            <Trans>地址</Trans>
                          </FieldLabel>
                          <Input
                            id="host-addr"
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            placeholder="192.168.1.10"
                            autoCapitalize="off"
                            autoCorrect="off"
                            autoComplete="off"
                            spellCheck={false}
                            className="font-mono"
                            aria-invalid={!!error}
                            aria-describedby={
                              error ? "host-addr-error" : undefined
                            }
                          />
                          {error ? (
                            <FieldError id="host-addr-error">
                              {error}
                            </FieldError>
                          ) : null}
                        </UiField>
                      );
                    }}
                  </form.Field>
                  <form.Field name="port">
                    {(field) => {
                      const error = firstFormError(field.state.meta.errors);
                      return (
                        <UiField data-invalid={!!error}>
                          <FieldLabel htmlFor="host-port">
                            <Trans>端口</Trans>
                          </FieldLabel>
                          <Input
                            id="host-port"
                            type="number"
                            inputMode="numeric"
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            className="font-mono tabular-nums"
                            aria-invalid={!!error}
                            aria-describedby={
                              error ? "host-port-error" : undefined
                            }
                          />
                          {error ? (
                            <FieldError id="host-port-error">
                              {error}
                            </FieldError>
                          ) : null}
                        </UiField>
                      );
                    }}
                  </form.Field>
                </div>

                <form.Field name="username">
                  {(field) => (
                    <UiField>
                      <FieldLabel htmlFor="host-user">
                        <Trans>用户名</Trans>
                      </FieldLabel>
                      <Input
                        id="host-user"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder="root"
                        autoCapitalize="off"
                        autoCorrect="off"
                        autoComplete="off"
                        spellCheck={false}
                        className="font-mono"
                      />
                      <FieldDescription>
                        <Trans comment="主机表单用户名为空时的实际回退顺序">
                          留空则用 SSH 配置或系统用户
                        </Trans>
                      </FieldDescription>
                    </UiField>
                  )}
                </form.Field>
              </FieldGroup>

              <div className="border-border/70 border-t pt-4">
                <FieldGroup>
                  <form.Field name="authType">
                    {(field) => (
                      <UiField>
                        <FieldLabel>
                          <Trans>认证方式</Trans>
                        </FieldLabel>
                        <Tabs
                          value={field.state.value}
                          onValueChange={(v) => {
                            if (v === "password" || v === "key")
                              field.handleChange(v);
                          }}
                          className="gap-0"
                        >
                          <TabsList className="grid w-full grid-cols-2">
                            <TabsTrigger value="password">
                              <Trans>密码</Trans>
                            </TabsTrigger>
                            <TabsTrigger value="key">
                              <Trans>密钥</Trans>
                            </TabsTrigger>
                          </TabsList>
                        </Tabs>
                      </UiField>
                    )}
                  </form.Field>

                  <form.Subscribe
                    selector={(state) => ({
                      authType: state.values.authType,
                      keyId: state.values.keyId,
                    })}
                  >
                    {({ authType, keyId }) => {
                      const hasPassphrase =
                        authType === "key" &&
                        Boolean(
                          keys.find((key) => key.id === keyId)?.hasPassphrase,
                        );
                      return (
                        <AnimatedHeight
                          transitionKey={`${authType}:${hasPassphrase}`}
                          innerClassName="flex min-h-24 flex-col gap-4"
                        >
                          {authType === "password" ? (
                            <form.Field name="password">
                              {(field) => (
                                <UiField>
                                  <div className="flex h-5 items-center justify-between gap-2">
                                    <FieldLabel htmlFor="host-pw">
                                      <Trans>密码</Trans>
                                    </FieldLabel>
                                  </div>
                                  <PasswordInput
                                    id="host-pw"
                                    value={field.state.value ?? ""}
                                    onBlur={field.handleBlur}
                                    onChange={(e) =>
                                      field.handleChange(e.target.value)
                                    }
                                  />
                                </UiField>
                              )}
                            </form.Field>
                          ) : (
                            <form.Field name="keyId">
                              {(field) => {
                                const missingKeys = keys.length === 0;
                                const error = firstFormError(
                                  field.state.meta.errors,
                                );
                                const selectedKey = keys.find(
                                  (key) => key.id === field.state.value,
                                );
                                return (
                                  <>
                                    <UiField data-invalid={!!error}>
                                      <div className="flex min-h-5 items-center justify-between gap-2 md:h-5">
                                        <FieldLabel htmlFor="host-key">
                                          <Trans>密钥</Trans>
                                        </FieldLabel>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="xs"
                                          className="md:-my-2 md:-mr-2"
                                          onClick={() =>
                                            setKeyManagerOpen(true)
                                          }
                                        >
                                          <KeyRound data-icon="inline-start" />
                                          <Trans>管理 / 导入密钥</Trans>
                                        </Button>
                                      </div>
                                      <Select
                                        value={field.state.value ?? ""}
                                        onValueChange={(v) => {
                                          field.handleChange(v || null);
                                          // 换用其它密钥后旧口令不再适用。
                                          if (passphraseRef.current)
                                            passphraseRef.current.value = "";
                                        }}
                                        disabled={missingKeys}
                                      >
                                        <SelectTrigger
                                          id="host-key"
                                          className="w-full"
                                          aria-invalid={!!error}
                                          aria-describedby={
                                            error ? "host-key-error" : undefined
                                          }
                                        >
                                          <SelectValue
                                            placeholder={
                                              missingKeys
                                                ? t`请先导入私钥`
                                                : t`选择私钥`
                                            }
                                          />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectGroup>
                                            {keys.map((k) => (
                                              <SelectItem
                                                key={k.id}
                                                value={k.id}
                                              >
                                                {k.label}
                                                {k.hasPassphrase ? (
                                                  <Badge
                                                    variant="secondary"
                                                    className="ml-1.5"
                                                  >
                                                    <Trans>需口令</Trans>
                                                  </Badge>
                                                ) : null}
                                              </SelectItem>
                                            ))}
                                          </SelectGroup>
                                        </SelectContent>
                                      </Select>
                                      {missingKeys ? (
                                        <FieldDescription>
                                          <Trans>暂无密钥，请先导入</Trans>
                                        </FieldDescription>
                                      ) : error ? (
                                        <FieldError id="host-key-error">
                                          {error}
                                        </FieldError>
                                      ) : null}
                                    </UiField>
                                    {selectedKey?.hasPassphrase ? (
                                      <UiField>
                                        <FieldLabel htmlFor="host-key-passphrase">
                                          <Trans comment="主机表单中仅用于测试连接的密钥口令">
                                            密钥口令（仅用于测试）
                                          </Trans>
                                        </FieldLabel>
                                        <PasswordInput
                                          id="host-key-passphrase"
                                          ref={passphraseRef}
                                          onChange={resetTestState}
                                          autoComplete="off"
                                          aria-describedby="host-key-passphrase-desc"
                                        />
                                        <FieldDescription id="host-key-passphrase-desc">
                                          <Trans>
                                            不会保存，仅在测试连接时使用
                                          </Trans>
                                        </FieldDescription>
                                      </UiField>
                                    ) : null}
                                  </>
                                );
                              }}
                            </form.Field>
                          )}
                        </AnimatedHeight>
                      );
                    }}
                  </form.Subscribe>

                  <form.Field name="defaultPath">
                    {(field) => {
                      const pathField = (
                        <UiField>
                          {desktop ? (
                            <FieldLabel htmlFor="host-defpath">
                              <Trans>默认目录</Trans>
                            </FieldLabel>
                          ) : null}
                          <Input
                            id="host-defpath"
                            value={field.state.value ?? ""}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            placeholder="/var/www"
                            aria-label={t`默认目录`}
                            className="font-mono"
                          />
                          <FieldDescription>
                            <Trans comment="默认目录为空或不存在时的回退行为">
                              留空或目录不存在时使用主目录
                            </Trans>
                          </FieldDescription>
                        </UiField>
                      );
                      if (desktop) return pathField;
                      return (
                        <div className="border-border/60 border-t pt-2">
                          <button
                            type="button"
                            aria-expanded={advancedOpen}
                            onClick={() => setAdvancedOpen((v) => !v)}
                            className="text-muted-foreground hover:text-foreground flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 text-xs font-medium transition-colors [-webkit-tap-highlight-color:transparent]"
                          >
                            <span>
                              <Trans>默认目录</Trans>
                            </span>
                            <ChevronRight
                              aria-hidden
                              className={cn(
                                "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
                                advancedOpen && "rotate-90",
                              )}
                            />
                          </button>
                          <CollapsibleMotion open={advancedOpen}>
                            <div className="pt-2">{pathField}</div>
                          </CollapsibleMotion>
                        </div>
                      );
                    }}
                  </form.Field>
                </FieldGroup>
              </div>

              {testFeedback?.kind === "success" ? (
                <div
                  role="status"
                  className="border-success/30 bg-success/8 text-success flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs"
                >
                  <CircleCheck
                    aria-hidden
                    className="mt-0.5 size-3.5 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">
                      <Trans>连接成功</Trans>
                    </span>
                    <p className="text-foreground/85 mt-0.5 font-mono text-[11px] wrap-break-word">
                      {testFeedback.detail}
                    </p>
                  </div>
                </div>
              ) : testFeedback?.kind === "error" ? (
                <InlineErrorBanner>{testFeedback.detail}</InlineErrorBanner>
              ) : null}

              {submitError ? (
                <InlineErrorBanner>{submitError}</InlineErrorBanner>
              ) : null}
            </form>
          </DialogLayoutBody>

          <DialogLayoutFooter className="max-md:flex-wrap">
            <Button
              type="button"
              variant="ghost"
              className="max-md:basis-full md:mr-auto"
              onClick={() => void testConnection()}
              disabled={isTesting}
            >
              {isTesting ? (
                <LoaderCircle
                  data-icon="inline-start"
                  className="motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <PlugZap data-icon="inline-start" aria-hidden="true" />
              )}
              {isTesting ? t`测试中…` : t`测试连接`}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
            >
              <Trans>取消</Trans>
            </Button>
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <Button
                  type="submit"
                  form="ssh-host-form"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? t`保存中…` : t`保存`}
                </Button>
              )}
            </form.Subscribe>
          </DialogLayoutFooter>
        </DialogLayoutContent>
      </Dialog>
      <KeyManager open={keyManagerOpen} onOpenChange={setKeyManagerOpen} />
      <HostKeyPrompt
        challenge={hostKeyChallenge}
        busy={trustingHostKey}
        onCancel={cancelHostKey}
        onTrust={(challenge) => void trustAndRetest(challenge)}
      />
    </>
  );
}
