import { useLingui } from "@lingui/react/macro";

import EntryStatusBadge, {
  type EntryStatusVariant,
} from "~/features/navigation/EntryStatusBadge";
import { describeError } from "~/lib/errors";
import { isDesktopPlatform } from "~/lib/platform";

import { useMcpServiceStatus } from "./status";

/**
 * MCP 服务状态徽标：不单独提供入口。
 * - `trailing`：放在导航行右侧的状态点，用于展开侧栏和设置二级导航；
 * - `overlay`：叠在设置图标右上角的徽标，与活动入口徽标一致，用于折叠侧栏。
 */
export default function McpStatusBadge({
  variant = "trailing",
}: {
  variant?: EntryStatusVariant;
}) {
  if (!isDesktopPlatform()) return null;
  return <McpStatusBadgeInner variant={variant} />;
}

function McpStatusBadgeInner({ variant }: { variant: EntryStatusVariant }) {
  const { t } = useLingui();
  const query = useMcpServiceStatus();
  if (query.isPending) return null;
  const state = query.isError
    ? "unavailable"
    : (query.data?.state ?? "stopped");
  if (state === "stopped") return null;
  const label =
    state === "starting"
      ? t`正在启动`
      : state === "running"
        ? t`运行中`
        : state === "stopping"
          ? t`正在停止`
          : state === "error"
            ? t`异常`
            : t`状态不可用`;
  const errorText =
    state === "error" && query.data?.error
      ? describeError(query.data.error, t)
      : null;
  const service = t`MCP 服务`;
  const accessibleLabel = errorText
    ? `${service}：${label}，${errorText}`
    : `${service}：${label}`;
  const tone =
    state === "running"
      ? "success"
      : state === "starting" || state === "stopping"
        ? "warning"
        : state === "unavailable"
          ? "muted"
          : "error";

  return (
    <EntryStatusBadge
      variant={variant}
      tone={tone}
      status={state}
      label={accessibleLabel}
    />
  );
}
