import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { Compass, Home, RefreshCw, TriangleAlert } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { StateView } from "~/components/workbench";
import { describeError } from "~/lib/errors";

interface BoundaryProps {
  children: ReactNode;
}

interface BoundaryState {
  error: unknown;
}

/** 顶层 React 错误边界：兜住未捕获的渲染异常，避免整页白屏无出口。 */
export class AppErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error !== null) {
      return (
        <div className="bg-background text-foreground flex h-dvh w-full items-center justify-center p-6">
          <AppCrashFallback
            error={this.state.error}
            onRetry={this.handleReset}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

function AppCrashFallback({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useLingui();
  const detail = describeError(error, t);

  return (
    <StateView
      kind="error"
      icon={<TriangleAlert className="size-4" />}
      title={<Trans>页面遇到意外错误</Trans>}
      description={detail}
      action={
        <>
          <Button variant="soft" size="sm" onClick={onRetry}>
            <RefreshCw data-icon="inline-start" />
            <Trans>重试</Trans>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.location.reload()}
          >
            <Trans>重新加载应用</Trans>
          </Button>
        </>
      }
    />
  );
}

/** 路由级运行期错误兜底：保留应用外观并提供重试与返回首页出口。 */
export function RouteErrorFallback({
  error,
  reset,
}: {
  error: unknown;
  reset: () => void;
}) {
  const { t } = useLingui();
  const detail = describeError(error, t);

  return (
    <main className="bg-background text-foreground flex h-full min-h-0 flex-1 items-center justify-center p-6">
      <StateView
        kind="error"
        icon={<TriangleAlert className="size-4" />}
        title={<Trans>页面加载失败</Trans>}
        description={detail}
        action={
          <>
            <Button variant="soft" size="sm" onClick={reset}>
              <RefreshCw data-icon="inline-start" />
              <Trans>重试</Trans>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/" search={{ category: "tools" }}>
                <Home data-icon="inline-start" />
                <Trans>返回首页</Trans>
              </Link>
            </Button>
          </>
        }
      />
    </main>
  );
}

/** 路由未匹配兜底：避免无效深链露出框架默认纯文本 404。 */
export function RouteNotFoundFallback() {
  return (
    <main className="bg-background text-foreground flex h-full min-h-0 flex-1 items-center justify-center p-6">
      <StateView
        kind="empty"
        icon={<Compass className="size-4" />}
        title={<Trans>页面不存在</Trans>}
        description={<Trans>当前地址没有对应的功能页面。</Trans>}
        action={
          <Button variant="soft" size="sm" asChild>
            <Link to="/" search={{ category: "tools" }}>
              <Home data-icon="inline-start" />
              <Trans>返回首页</Trans>
            </Link>
          </Button>
        }
      />
    </main>
  );
}
