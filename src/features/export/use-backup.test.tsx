// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { type BackupController, useBackup } from "./use-backup";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("数据备份默认加密策略", () => {
  let host: HTMLDivElement;
  let root: Root;
  let latest: BackupController | null = null;

  function Harness() {
    latest = useBackup();
    return null;
  }

  beforeEach(() => {
    latest = null;
    i18n.loadAndActivate({ locale: "zh-CN", messages: {} });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it("包含密码库或主机时默认开启加密，取消两项后自动关闭，且尊重用户手动切换", async () => {
    await act(async () => {
      root.render(
        <I18nProvider i18n={i18n}>
          <Harness />
        </I18nProvider>,
      );
    });

    expect(latest?.encrypted).toBe(true);
    expect(latest?.hasSensitiveSelected).toBe(true);

    // 取消勾选密码库与主机后自动关闭默认加密
    await act(async () => {
      latest!.toggle("vault");
    });
    expect(latest?.encrypted).toBe(true);

    await act(async () => {
      latest!.toggle("hosts");
    });
    expect(latest?.hasSensitiveSelected).toBe(false);
    expect(latest?.encrypted).toBe(false);

    // 重新勾选敏感分区后再次自动开启
    await act(async () => {
      latest!.toggle("vault");
    });
    expect(latest?.encrypted).toBe(true);

    // 用户手动关闭后，即使再勾选主机也不应强行改回开启
    await act(async () => {
      latest!.setEncrypted(false);
    });
    expect(latest?.encrypted).toBe(false);

    await act(async () => {
      latest!.toggle("hosts");
    });
    expect(latest?.encrypted).toBe(false);
    expect(latest?.hasSensitiveSelected).toBe(true);
  });
});
