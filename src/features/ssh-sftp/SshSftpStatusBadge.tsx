import { useLingui } from "@lingui/react/macro";

import EntryStatusBadge, {
  type EntryStatusVariant,
} from "~/features/navigation/EntryStatusBadge";
import { useSessionsStore } from "~/store/sessions";

/**
 * SSH / SFTP 会话状态徽标：连接失败优先，其次连接中，最后已连接。
 * 展开时在行右侧显示状态点与已连接数量，折叠时叠加在图标右上角。
 */
export default function SshSftpStatusBadge({
  variant = "trailing",
}: {
  variant?: EntryStatusVariant;
}) {
  const { t } = useLingui();
  const sessions = useSessionsStore((state) => state.sessions);
  const connected = sessions.filter(
    (session) => session.status === "connected",
  ).length;
  const connecting = sessions.filter(
    (session) => session.status === "connecting",
  ).length;
  const failed = sessions.filter(
    (session) => session.status === "error",
  ).length;
  if (connected + connecting + failed === 0) return null;
  const tone = failed > 0 ? "error" : connecting > 0 ? "warning" : "success";
  const status =
    failed > 0 ? "error" : connecting > 0 ? "connecting" : "connected";
  const parts: string[] = [];
  if (connected > 0) parts.push(`${t`已连接`} ${connected}`);
  if (connecting > 0) parts.push(`${t`连接中`} ${connecting}`);
  if (failed > 0) parts.push(`${t`连接失败`} ${failed}`);
  const label = `SSH / SFTP：${parts.join("，")}`;

  return (
    <EntryStatusBadge
      variant={variant}
      tone={tone}
      status={status}
      label={label}
      count={connected}
      countFirst
    />
  );
}
