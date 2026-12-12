import { msg } from "@lingui/core/macro";

import { translate } from "~/i18n/translate";

export function lanPermissionLabel(value?: string | null) {
  if (value === "readOnly") return translate(msg`只读`);
  if (value === "uploadOnly") return translate(msg`仅上传`);
  return translate(msg`读写`);
}

export function lanSecurityModeLabel(value?: string | null) {
  if (value === "trusted") return translate(msg`白名单`);
  if (value === "open") {
    return translate(
      msg({
        context: "LAN security mode",
        comment: "Security mode that allows LAN access without authentication",
        message: "开放",
      }),
    );
  }
  return translate(msg`确认码`);
}
