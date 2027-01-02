import { Component, type ReactNode } from "react";

/** 模块加载或初始化失败只影响装饰层，原控件继续持有交互与焦点。 */
export class SurfaceBoundary extends Component<{
  children: ReactNode;
  fallback?: ReactNode;
}> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed
      ? (this.props.fallback ?? null)
      : this.props.children;
  }
}
