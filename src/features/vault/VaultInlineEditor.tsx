import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { cn } from "cn";
import { ArrowLeft, Dices } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";

import CandidateInput from "~/components/CandidateInput";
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
import { FieldError } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { InputGroup } from "~/components/ui/input-group";
import { Label } from "~/components/ui/label";
import { PasswordInput } from "~/components/ui/password-input";
import { Textarea } from "~/components/ui/textarea";
import { MaterialInput } from "~/components/workbench/MaterialInput";
import { firstFormError } from "~/lib/form-errors";
import { isDesktopPlatform } from "~/lib/platform";
import type { VaultEntry, VaultEntryInput } from "~/types";

import VaultPane from "./VaultPane";

const PASSWORD_CHARSET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_";

export function generateStrongPassword(length = 20): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(
    bytes,
    (byte) => PASSWORD_CHARSET[byte % PASSWORD_CHARSET.length],
  ).join("");
}

export function passwordStrength(password: string): {
  level: 0 | 1 | 2 | 3;
  barClass: string;
} {
  if (!password) return { level: 0, barClass: "bg-muted" };
  let score = 0;
  if (password.length >= 10) score += 1;
  if (password.length >= 16) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;
  if (score <= 2) return { level: 1, barClass: "bg-destructive" };
  if (score <= 3) return { level: 2, barClass: "bg-warning" };
  return { level: 3, barClass: "bg-success" };
}

function normalizeFormValue(entry: VaultEntry | null) {
  return {
    title: entry?.title ?? "",
    username: entry?.username ?? "",
    password: entry?.password ?? "",
    url: entry?.url ?? "",
    category: entry?.category ?? "",
    notes: entry?.notes ?? "",
  };
}

/** 密码本右侧原位编辑器：双列紧凑布局 + 实时强密码生成与强度条 + 未保存离开保护。 */
export default function VaultInlineEditor({
  entry,
  liquid,
  categories,
  busy,
  showBack,
  onCancel,
  onDirtyChange,
  onSubmit,
}: {
  entry: VaultEntry | null;
  liquid: boolean;
  categories: string[];
  busy: boolean;
  showBack: boolean;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSubmit: (input: VaultEntryInput) => Promise<void>;
}) {
  const { t } = useLingui();
  const [discard, setDiscard] = useState(false);

  const schema = z.object({
    title: z
      .string()
      .trim()
      .min(1, t`请填写标题`),
    username: z.string(),
    password: z.string(),
    url: z
      .string()
      .trim()
      .refine(
        (value) => !value || /^https?:\/\/.+/i.test(value),
        t`网址需以 http:// 或 https:// 开头`,
      ),
    category: z.string(),
    notes: z.string(),
  });

  const form = useForm({
    defaultValues: normalizeFormValue(entry),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      await onSubmit({
        title: value.title.trim(),
        username: value.username.trim() || null,
        password: value.password || null,
        url: value.url.trim() || null,
        category: value.category.trim() || null,
        notes: value.notes.trim() || null,
      });
    },
  });

  useEffect(() => {
    form.reset(normalizeFormValue(entry));
    onDirtyChange?.(false);
  }, [entry, form, onDirtyChange]);

  useEffect(() => {
    if (!onDirtyChange) return;
    onDirtyChange(form.state.isDirty);
    const subscription = form.store.subscribe(() => {
      onDirtyChange(form.state.isDirty);
    });
    return () => {
      subscription.unsubscribe();
      onDirtyChange(false);
    };
  }, [form, onDirtyChange]);

  function requestCancel() {
    if (busy) return;
    if (form.state.isDirty) setDiscard(true);
    else onCancel();
  }

  const desktopPlatform = isDesktopPlatform();
  const FieldInput = desktopPlatform ? MaterialInput : Input;
  const header = (
    <>
      <div className="flex items-center gap-2">
        {showBack ? (
          <Button
            variant={liquid ? "outline" : "ghost"}
            size="icon-sm"
            aria-label={t`取消`}
            onClick={requestCancel}
          >
            <ArrowLeft />
          </Button>
        ) : null}
        <h2 className="text-sm font-semibold">
          {entry ? <Trans>编辑账号</Trans> : <Trans>新建账号</Trans>}
        </h2>
      </div>
      {!showBack ? (
        <div
          className={
            liquid ? "flex items-center gap-2" : "flex items-center gap-1.5"
          }
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={requestCancel}
          >
            <Trans>取消</Trans>
          </Button>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <Button
                type="submit"
                form="vault-inline-form"
                size="sm"
                disabled={busy || submitting}
              >
                <Trans>保存</Trans>
              </Button>
            )}
          </form.Subscribe>
        </div>
      ) : null}
    </>
  );
  const footer = showBack ? (
    <div className="grid grid-cols-2 gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={requestCancel}
      >
        <Trans>取消</Trans>
      </Button>
      <form.Subscribe selector={(s) => s.isSubmitting}>
        {(submitting) => (
          <Button
            type="submit"
            form="vault-inline-form"
            disabled={busy || submitting}
          >
            <Trans>保存</Trans>
          </Button>
        )}
      </form.Subscribe>
    </div>
  ) : null;

  return (
    <>
      <VaultPane
        liquid={liquid}
        showBack={showBack}
        editing
        header={header}
        footer={footer}
      >
        <form
          id="vault-inline-form"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          className={liquid ? "@container/editor" : "mx-auto max-w-2xl"}
        >
          <fieldset disabled={busy} className="flex flex-col gap-4">
            <div
              className={cn(
                "grid gap-3",
                liquid ? "@min-[26rem]/editor:grid-cols-2" : "sm:grid-cols-2",
              )}
            >
              <form.Field name="title">
                {(field) => {
                  const error = firstFormError(field.state.meta.errors);
                  return (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="vault-title" className="text-xs">
                        <Trans>标题</Trans>
                      </Label>
                      <FieldInput
                        id="vault-title"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder={t`例如：GitHub / 公司邮箱`}
                        aria-invalid={!!error}
                        aria-describedby={
                          error ? "vault-title-error" : undefined
                        }
                        autoFocus={!showBack && !entry}
                      />
                      {error ? (
                        <FieldError id="vault-title-error">{error}</FieldError>
                      ) : null}
                    </div>
                  );
                }}
              </form.Field>
              <form.Field name="category">
                {(field) => (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="vault-category" className="text-xs">
                      <Trans>分类</Trans>
                    </Label>
                    <CandidateInput
                      id="vault-category"
                      value={field.state.value}
                      candidates={categories}
                      onChange={field.handleChange}
                      disabled={busy}
                      required={false}
                    />
                  </div>
                )}
              </form.Field>
            </div>

            <div
              className={cn(
                "grid gap-3",
                liquid ? "@min-[26rem]/editor:grid-cols-2" : "sm:grid-cols-2",
              )}
            >
              <form.Field name="username">
                {(field) => (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="vault-username" className="text-xs">
                      <Trans>账号</Trans>
                    </Label>
                    <FieldInput
                      id="vault-username"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </div>
                )}
              </form.Field>
              <form.Field name="url">
                {(field) => {
                  const error = firstFormError(field.state.meta.errors);
                  return (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="vault-url" className="text-xs">
                        <Trans>网址</Trans>
                      </Label>
                      <FieldInput
                        id="vault-url"
                        type="url"
                        inputMode="url"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder="https://"
                        aria-invalid={!!error}
                        aria-describedby={error ? "vault-url-error" : undefined}
                      />
                      {error ? (
                        <FieldError id="vault-url-error">{error}</FieldError>
                      ) : null}
                    </div>
                  );
                }}
              </form.Field>
            </div>

            <form.Field name="password">
              {(field) => {
                const strength = passwordStrength(field.state.value);
                return (
                  <div className="flex flex-col gap-1.5">
                    <div
                      className={cn(
                        "flex min-h-5 items-center justify-between gap-2",
                        !liquid && "md:h-5",
                      )}
                    >
                      <Label htmlFor="vault-password" className="text-xs">
                        <Trans>密码</Trans>
                      </Label>
                      <Button
                        type="button"
                        variant={liquid ? "outline" : "ghost"}
                        size={liquid ? "sm" : "xs"}
                        className={liquid ? undefined : "md:-my-2 md:-mr-2"}
                        onClick={() =>
                          field.handleChange(generateStrongPassword())
                        }
                      >
                        <Dices data-icon="inline-start" />
                        <Trans>生成强密码</Trans>
                      </Button>
                    </div>
                    <PasswordInput
                      id="vault-password"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                    {field.state.value ? (
                      <div className="flex items-center gap-2 pt-0.5">
                        <div className="flex gap-1">
                          {[1, 2, 3].map((step) => (
                            <span
                              key={step}
                              className={cn(
                                "h-1 w-8 rounded-full transition-colors",
                                strength.level >= step
                                  ? strength.barClass
                                  : "bg-muted",
                              )}
                            />
                          ))}
                        </div>
                        <span className="text-muted-foreground text-[11px]">
                          {strength.level === 3
                            ? t`强密码`
                            : strength.level === 2
                              ? t`中等强度`
                              : t`建议增强`}
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              }}
            </form.Field>

            <form.Field name="notes">
              {(field) => {
                const notes = (
                  <Textarea
                    id="vault-notes"
                    data-slot={liquid ? "input-group-control" : "textarea"}
                    className={
                      liquid ? "border-0 px-4 focus-visible:ring-0" : undefined
                    }
                    rows={4}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                );
                return (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="vault-notes" className="text-xs">
                      <Trans>备注</Trans>
                    </Label>
                    {desktopPlatform ? (
                      <InputGroup
                        role={liquid ? "group" : undefined}
                        style={
                          liquid
                            ? {
                                borderRadius:
                                  "calc(var(--liquid-control-height) / 2)",
                              }
                            : { display: "contents" }
                        }
                      >
                        {notes}
                      </InputGroup>
                    ) : (
                      notes
                    )}
                  </div>
                );
              }}
            </form.Field>
          </fieldset>
        </form>
      </VaultPane>

      <AlertDialog open={discard} onOpenChange={setDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>放弃未保存的修改？</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>关闭后，本次修改不会保存。</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>继续编辑</Trans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setDiscard(false);
                onCancel();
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
