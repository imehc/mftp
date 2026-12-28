import { useLingui } from "@lingui/react/macro";

import EntryStatusBadge, {
  type EntryStatusVariant,
} from "~/features/navigation/EntryStatusBadge";
import { isDesktopPlatform } from "~/lib/platform";

import { useLanServiceStatus } from "./status";

/** 局域网传输服务运行状态徽标，与侧栏其他模块的状态点保持一致。 */
export default function LanStatusBadge({
  variant = "trailing",
}: {
  variant?: EntryStatusVariant;
}) {
  if (!isDesktopPlatform()) return null;
  return <LanStatusBadgeInner variant={variant} />;
}

function LanStatusBadgeInner({ variant }: { variant: EntryStatusVariant }) {
  const { t } = useLingui();
  const query = useLanServiceStatus();
  if (query.isPending) return null;
  const service = t`局域网传输`;
  if (query.isError) {
    return (
      <EntryStatusBadge
        variant={variant}
        tone="muted"
        status="unavailable"
        label={`${service}：${t`状态不可用`}`}
      />
    );
  }
  if (!query.data?.running) return null;
  return (
    <EntryStatusBadge
      variant={variant}
      tone="success"
      status="running"
      label={`${service}：${t`运行中`}`}
    />
  );
}
