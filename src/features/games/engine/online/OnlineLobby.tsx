import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import {
  ArrowLeft,
  KeyRound,
  Link2,
  Plus,
  Radar,
  RefreshCw,
  UserRound,
  Users,
} from "lucide-react";
import { useState } from "react";

import AppPageContent from "~/components/AppPageContent";
import { CopyButton } from "~/components/CopyButton";
import { LightNotice, type LightNoticeMessage } from "~/components/LightNotice";
import { ToolPageHeader } from "~/components/ToolPageHeader";
import { Button } from "~/components/ui/button";
import { Dialog, DialogTitle } from "~/components/ui/dialog";
import {
  DialogLayoutBody,
  DialogLayoutContent,
  DialogLayoutFooter,
  DialogLayoutHeader,
} from "~/components/ui/dialog-layout";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { PasswordInput } from "~/components/ui/password-input";
import {
  HairlineList,
  InlineErrorBanner,
  PropertyRow,
  SurfacePanel,
} from "~/components/workbench";
import { describeError } from "~/lib/errors";
import { useDesktopLayout } from "~/lib/use-desktop-layout";

import { gameMetadata } from "../game-catalog";
import type { MoveParser } from "./protocol";
import type { RoomOwner } from "./roomOwner";
import { useOnlineLobby } from "./use-online-lobby";

export function OnlineLobby<M>({
  gameId,
  parseMove,
  owner,
  onExit,
}: {
  gameId: string;
  parseMove: MoveParser<M>;
  owner: RoomOwner<M>;
  onExit: () => void;
}) {
  const { t } = useLingui();
  const desktop = useDesktopLayout();
  const c = useOnlineLobby(gameId, parseMove, owner);
  const [notice, setNotice] = useState<LightNoticeMessage | null>(null);
  const [mobileTab, setMobileTab] = useState<"join" | "create">("join");
  const meta = gameMetadata(gameId);

  const report = (error: unknown) =>
    setNotice({
      id: crypto.randomUUID(),
      message: describeError(error, t),
      tone: "error",
    });

  const back = async () => {
    await c.cancel();
    onExit();
  };

  return (
    <>
      <ToolPageHeader
        showHome={false}
        showActivity={false}
        title={
          c.hosting?.roomName ||
          (meta ? (
            <>
              {meta.title} · <Trans>联机大厅</Trans>
            </>
          ) : (
            <Trans>联机对局</Trans>
          ))
        }
        leading={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t`返回模式选择`}
            disabled={c.cancelling}
            onClick={() => void back()}
          >
            <ArrowLeft />
          </Button>
        }
        trailing={
          c.hosting ? (
            <Button
              variant="ghost"
              size="sm"
              className="hidden md:inline-flex"
              disabled={c.busy}
              onClick={() => void c.cancel()}
            >
              <Trans>取消等待</Trans>
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t`刷新房间`}
              title={t`刷新房间`}
              disabled={c.discovery.scanning || c.busy}
              onClick={c.discovery.refresh}
            >
              <RefreshCw
                className={
                  c.discovery.scanning ? "motion-safe:animate-spin" : undefined
                }
              />
            </Button>
          )
        }
      />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <AppPageContent bottomInset="scroll">
          {c.hosting ? (
            <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
              <SurfacePanel
                variant="inset"
                className="flex flex-col gap-4 p-4 md:p-5"
              >
                <div className="flex items-center gap-3">
                  <span className="bg-accent-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
                    <Radar aria-hidden className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-sm font-semibold">
                        {c.hosting.roomName || <Trans>等待对手加入…</Trans>}
                      </h2>
                      <span className="bg-success/12 text-success inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium">
                        <span
                          aria-hidden
                          className="bg-success size-1.5 rounded-full motion-safe:animate-pulse"
                        />
                        <Trans>等待加入</Trans>
                      </span>
                    </div>
                  </div>
                </div>

                <HairlineList className="border-border/70 border-t">
                  <PropertyRow
                    label={
                      <span className="text-muted-foreground text-xs font-normal">
                        <Trans>地址</Trans>
                      </span>
                    }
                    className="min-h-10 py-2"
                  >
                    <span className="font-mono text-sm font-medium break-all tabular-nums">
                      {c.hosting.host}:{c.hosting.port}
                    </span>
                    <CopyButton
                      value={`${c.hosting.host}:${c.hosting.port}`}
                      variant="ghost"
                      size="icon-sm"
                      label={t`复制地址`}
                      onError={report}
                    />
                  </PropertyRow>
                  {c.hosting.code ? (
                    <PropertyRow
                      label={
                        <span className="text-muted-foreground text-xs font-normal">
                          <Trans>房间码</Trans>
                        </span>
                      }
                      className="min-h-10 py-2"
                    >
                      <span className="font-mono text-sm font-medium tabular-nums">
                        {c.hosting.code}
                      </span>
                      <CopyButton
                        value={c.hosting.code}
                        variant="ghost"
                        size="icon-sm"
                        label={t`复制房间码`}
                        onError={report}
                      />
                    </PropertyRow>
                  ) : null}
                </HairlineList>

                <div className="pt-1">
                  <Button
                    variant="outline"
                    fullWidth
                    className="md:w-auto"
                    disabled={c.busy}
                    onClick={() => void c.cancel()}
                  >
                    <Trans>取消等待</Trans>
                  </Button>
                </div>
              </SurfacePanel>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              {/* 共享昵称条：创建与加入房间共用同一玩家昵称 */}
              <SurfacePanel variant="subtle" className="px-3.5 py-1.5">
                <PropertyRow
                  icon={<UserRound aria-hidden className="size-4" />}
                  label={
                    <label htmlFor="lobby-nickname" className="cursor-pointer">
                      <Trans>昵称</Trans>
                    </label>
                  }
                  className="min-h-0 py-0.5"
                >
                  <Input
                    id="lobby-nickname"
                    variant="quiet"
                    className="w-40 text-right md:w-48"
                    value={c.nickname}
                    disabled={c.busy}
                    onChange={(e) => c.setNickname(e.target.value)}
                    placeholder={t`玩家`}
                  />
                </PropertyRow>
              </SurfacePanel>

              {/* 移动端分段切换：无需滚过空列表即可直接创建房间 */}
              <div
                role="tablist"
                aria-label={t`联机方式`}
                className="border-border/75 bg-muted/55 grid grid-cols-2 gap-1 rounded-lg border p-1 md:hidden"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === "join"}
                  onClick={() => setMobileTab("join")}
                  className={cn(
                    "focus-visible:ring-ring flex min-h-9 cursor-pointer items-center justify-center rounded-md px-3 text-xs transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none",
                    mobileTab === "join"
                      ? "bg-background text-foreground ring-border/70 font-medium shadow-2xs ring-1"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Trans>加入房间</Trans>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === "create"}
                  onClick={() => setMobileTab("create")}
                  className={cn(
                    "focus-visible:ring-ring flex min-h-9 cursor-pointer items-center justify-center rounded-md px-3 text-xs transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none",
                    mobileTab === "create"
                      ? "bg-background text-foreground ring-border/70 font-medium shadow-2xs ring-1"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Trans>创建房间</Trans>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:items-start">
                <SurfacePanel
                  variant="inset"
                  title={
                    <span className="inline-flex items-center gap-2">
                      <span>
                        <Trans>附近的房间</Trans>
                      </span>
                      {c.discovery.scanning ? (
                        <span className="text-muted-foreground/80 inline-flex items-center gap-1 text-[11px] font-normal">
                          <span
                            aria-hidden
                            className="bg-primary size-1.5 rounded-full motion-safe:animate-pulse"
                          />
                          <Trans>搜索中</Trans>
                        </span>
                      ) : null}
                    </span>
                  }
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={c.busy}
                      onClick={() => c.openJoin()}
                    >
                      {desktop ? <Link2 data-icon="inline-start" /> : null}
                      <Trans>输入地址</Trans>
                    </Button>
                  }
                  className={cn(
                    "p-4",
                    mobileTab !== "join" && "hidden md:block",
                  )}
                >
                  {c.discovery.error ? (
                    <InlineErrorBanner
                      action={
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={c.discovery.scanning || c.busy}
                          onClick={c.discovery.refresh}
                        >
                          <Trans>重试</Trans>
                        </Button>
                      }
                    >
                      {describeError(c.discovery.error, t)}
                    </InlineErrorBanner>
                  ) : c.discovery.rooms.length === 0 ? (
                    <div
                      role="status"
                      className="flex flex-col items-center gap-2 py-8 text-center"
                    >
                      <span className="bg-muted/70 text-muted-foreground flex size-9 items-center justify-center rounded-lg">
                        <Radar aria-hidden className="size-4" />
                      </span>
                      <p className="text-muted-foreground text-xs">
                        {c.discovery.scanning ? (
                          <Trans>正在搜索…</Trans>
                        ) : (
                          <Trans>未发现房间，可输入地址加入</Trans>
                        )}
                      </p>
                    </div>
                  ) : (
                    <HairlineList>
                      {c.discovery.rooms.map((room) => (
                        <div
                          key={room.roomId}
                          className="flex min-w-0 items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                        >
                          <span className="bg-muted/65 text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg">
                            <Users aria-hidden className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-sm font-medium">
                              <span className="truncate">
                                {room.roomName ?? t`房间`}
                              </span>
                              {room.hasCode ? (
                                <KeyRound
                                  className="text-muted-foreground size-3.5 shrink-0"
                                  aria-label={t`需要房间码`}
                                />
                              ) : null}
                            </div>
                            <p className="text-muted-foreground truncate text-xs">
                              {room.hostName ?? t`玩家`} ·{" "}
                              <span className="font-mono tabular-nums">
                                {room.ip}:{room.port}
                              </span>
                            </p>
                          </div>
                          <Button
                            variant="soft"
                            size="sm"
                            disabled={c.busy}
                            onClick={() => c.openJoin(room)}
                          >
                            <Trans>加入</Trans>
                          </Button>
                        </div>
                      ))}
                    </HairlineList>
                  )}
                </SurfacePanel>

                <SurfacePanel
                  variant="inset"
                  title={<Trans>创建房间</Trans>}
                  className={cn(
                    "p-4",
                    mobileTab !== "create" && "hidden md:block",
                  )}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void c.create();
                    }}
                  >
                    <fieldset
                      disabled={c.busy}
                      className="flex min-w-0 flex-col gap-4"
                    >
                      <FieldGroup density="compact">
                        <Field>
                          <FieldLabel htmlFor="room-name">
                            <Trans>房间名称</Trans>
                          </FieldLabel>
                          <Input
                            id="room-name"
                            value={c.roomName}
                            onChange={(e) => c.setRoomName(e.target.value)}
                            placeholder={t`房间名（可选）`}
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="room-code">
                            <Trans>房间码（可选）</Trans>
                          </FieldLabel>
                          <PasswordInput
                            id="room-code"
                            value={c.roomCode}
                            onChange={(e) => c.setRoomCode(e.target.value)}
                          />
                        </Field>
                      </FieldGroup>
                      <Button type="submit" variant="soft" fullWidth>
                        <Plus data-icon="inline-start" />
                        <Trans>创建房间</Trans>
                      </Button>
                    </fieldset>
                  </form>
                </SurfacePanel>
              </div>
            </div>
          )}

          {c.error && !c.joinOpen ? (
            <div className="mt-4">
              <InlineErrorBanner>{describeError(c.error, t)}</InlineErrorBanner>
            </div>
          ) : null}

          {c.busy && !c.hosting && !c.joinOpen ? (
            <div className="mt-4 flex justify-center">
              <Button
                variant="outline"
                disabled={c.cancelling}
                onClick={() => void c.cancel()}
              >
                <Trans>取消连接</Trans>
              </Button>
            </div>
          ) : null}

          <p className="app-description mt-4 text-center">
            <Trans>仅限同一局域网内联机</Trans>
          </p>
        </AppPageContent>
        <LightNotice notice={notice} duration={5000} />
      </div>

      <Dialog
        open={c.joinOpen}
        onOpenChange={(open) => {
          if (!open && !c.cancelling) void c.closeJoin();
        }}
      >
        <DialogLayoutContent
          placement="responsive-sheet"
          className="md:max-w-md"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogLayoutHeader showCloseButton>
            <DialogTitle>
              <Trans>加入房间</Trans>
            </DialogTitle>
          </DialogLayoutHeader>
          <DialogLayoutBody>
            <form
              id="join-room"
              onSubmit={(e) => {
                e.preventDefault();
                void c.join();
              }}
            >
              <fieldset disabled={c.busy} className="p-1">
                <FieldGroup density="compact">
                  <Field data-invalid={c.addressInvalid || undefined}>
                    <FieldLabel htmlFor="join-address">
                      <Trans>地址</Trans>
                    </FieldLabel>
                    <Input
                      id="join-address"
                      value={c.manualAddr}
                      onChange={(e) => c.setManualAddr(e.target.value)}
                      placeholder={t`IP:端口 直连`}
                      aria-invalid={c.addressInvalid}
                      aria-describedby={
                        c.addressInvalid ? "join-address-error" : undefined
                      }
                    />
                    {c.addressInvalid ? (
                      <FieldError id="join-address-error">
                        <Trans>地址格式应为 IP:端口</Trans>
                      </FieldError>
                    ) : null}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="join-nickname">
                      <Trans>昵称</Trans>
                    </FieldLabel>
                    <Input
                      id="join-nickname"
                      value={c.nickname}
                      onChange={(e) => c.setNickname(e.target.value)}
                      placeholder={t`玩家`}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="join-code">
                      <Trans>房间码</Trans>
                    </FieldLabel>
                    <PasswordInput
                      id="join-code"
                      value={c.joinCode}
                      onChange={(e) => c.setJoinCode(e.target.value)}
                      required={c.codeRequired}
                    />
                  </Field>
                </FieldGroup>
              </fieldset>
            </form>
            {c.error ? (
              <div className="mt-3">
                <InlineErrorBanner>
                  {describeError(c.error, t)}
                </InlineErrorBanner>
              </div>
            ) : null}
          </DialogLayoutBody>
          <DialogLayoutFooter>
            <Button
              variant="outline"
              disabled={c.cancelling}
              onClick={() => void c.closeJoin()}
            >
              {c.busy ? <Trans>取消连接</Trans> : <Trans>取消</Trans>}
            </Button>
            <Button
              type="submit"
              form="join-room"
              disabled={c.busy || (c.codeRequired && !c.joinCode.trim())}
            >
              {c.busy ? <Trans>连接中…</Trans> : <Trans>加入</Trans>}
            </Button>
          </DialogLayoutFooter>
        </DialogLayoutContent>
      </Dialog>
    </>
  );
}
