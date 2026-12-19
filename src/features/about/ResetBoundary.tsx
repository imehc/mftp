import { Trans, useLingui } from "@lingui/react/macro";
import { Check, RotateCcw } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { AppDataResetStep } from "~/bindings";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import {
  HairlineList,
  InlineErrorBanner,
  SurfacePanel,
} from "~/components/workbench";
import { describeError } from "~/lib/errors";

import {
  inspectReset,
  returnFromRejectedReset,
  startReset,
  useResetStore,
} from "./reset-runtime";

function StartupResetCheck({ label }: { label: string }) {
  const [showIndicator, setShowIndicator] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShowIndicator(true), 300);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div
      className="app-shell bg-background flex items-center justify-center"
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      {showIndicator ? (
        <Spinner aria-hidden className="motion-reduce:animate-none" />
      ) : null}
    </div>
  );
}

export default function ResetBoundary({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  const root = useRef<HTMLElement>(null);
  const { phase, progress, errors, failures, canReturn } = useResetStore();
  useEffect(() => {
    void inspectReset();
  }, []);
  useEffect(() => {
    if (phase !== "idle") root.current?.focus();
  }, [phase]);
  if (phase === "idle") return children;
  if (phase === "checking" && !progress && !errors.length)
    return <StartupResetCheck label={t`正在检查重置状态`} />;
  const busy = phase === "checking" || phase === "running";
  const finished = phase === "finished";
  const labels: Record<AppDataResetStep, string> = {
    poetry: t`诗词库与临时文件`,
    credentials: t`AI 密钥`,
    translation: t`离线翻译模型`,
    music: t({
      message: "音乐音频文件",
      comment: "应用重置进度中表示已下载和缓存的音乐文件清理步骤",
    }),
  };
  return (
    <div className="app-shell bg-background text-foreground">
      <main
        ref={root}
        tabIndex={-1}
        aria-labelledby="reset-title"
        className="ui-density-adaptive flex h-full overflow-y-auto p-4 outline-none"
      >
        <div className="m-auto flex w-full max-w-md flex-col items-center gap-4 text-center">
          <div className="flex flex-col items-center gap-2">
            <span
              aria-hidden
              className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-xl"
            >
              {busy ? (
                <Spinner className="motion-reduce:animate-none" />
              ) : finished ? (
                <Check className="text-success size-5" />
              ) : (
                <RotateCcw className="size-5" />
              )}
            </span>
            <h1
              id="reset-title"
              role="status"
              aria-live="polite"
              className="text-base font-semibold"
            >
              {phase === "checking"
                ? t`正在检查重置状态`
                : phase === "running"
                  ? t`正在清理应用数据`
                  : finished
                    ? t`应用重置已完成`
                    : progress
                      ? t`应用重置尚未完成`
                      : t`暂时无法完成重置`}
            </h1>
            {busy || finished ? null : (
              <p className="app-description max-w-sm">
                {progress
                  ? t`应用记录已清空。继续清理剩余内容后即可重新使用应用；下载和共享目录中的文件会保留。`
                  : t`请检查重置状态后再继续，避免重复清理。`}
              </p>
            )}
          </div>

          {progress ? (
            <SurfacePanel
              variant="inset"
              className="w-full px-3.5 py-1 text-left text-sm"
            >
              <HairlineList>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <Trans>应用记录</Trans>
                  </span>
                  <Badge variant="secondary" className="shrink-0">
                    <Trans comment="重置恢复页面，表示该阶段已经完成清理">
                      已清理
                    </Trans>
                  </Badge>
                </div>
                {(Object.keys(labels) as AppDataResetStep[]).map((step) => (
                  <div
                    key={step}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <span className="min-w-0">{labels[step]}</span>
                    <Badge
                      className="shrink-0"
                      variant={
                        progress.pending.includes(step)
                          ? "outline"
                          : "secondary"
                      }
                    >
                      {progress.pending.includes(step)
                        ? t({
                            message: "待处理",
                            comment: "重置尚未清理完成的阶段",
                          })
                        : t({
                            message: "已清理",
                            comment: "重置恢复页面，表示该阶段已经完成清理",
                          })}
                    </Badge>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <Trans>本地偏好与启动设置</Trans>
                  </span>
                  <Badge
                    className="shrink-0"
                    variant={finished ? "secondary" : "outline"}
                  >
                    {finished ? t`已完成` : t`待处理`}
                  </Badge>
                </div>
              </HairlineList>
            </SurfacePanel>
          ) : null}

          {failures.length > 0 || errors.length > 0 ? (
            <div className="flex w-full flex-col gap-2 text-left">
              {failures.map(({ step, error }) => (
                <InlineErrorBanner key={step} className="wrap-anywhere">
                  {labels[step]}：{describeError(error, t)}
                </InlineErrorBanner>
              ))}
              {errors.map((error, i) => (
                <InlineErrorBanner key={i} className="wrap-anywhere">
                  {describeError(error, t)}
                </InlineErrorBanner>
              ))}
            </div>
          ) : null}

          {!busy ? (
            <div className="flex flex-wrap justify-center gap-2">
              {finished ? (
                <Button
                  variant="soft"
                  onClick={() => window.location.assign("/")}
                >
                  <Trans>重新打开应用</Trans>
                </Button>
              ) : (
                <>
                  {progress ? (
                    <Button
                      variant="soft"
                      onClick={() => void startReset(true)}
                    >
                      <Trans comment="仅继续当前重置中未完成的清理，不再次清空主数据库">
                        继续完成重置
                      </Trans>
                    </Button>
                  ) : null}
                  <Button variant="outline" onClick={() => void inspectReset()}>
                    <Trans>检查状态</Trans>
                  </Button>
                  {canReturn ? (
                    <Button variant="outline" onClick={returnFromRejectedReset}>
                      <Trans>返回应用</Trans>
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
