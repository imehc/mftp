import { useLingui } from "@lingui/react/macro";
import { type RefObject, useRef, useState } from "react";
import { toast } from "sonner";

import {
  createHostTestSchema,
  type HostFormValues,
  hostFormValuesToInput,
} from "~/features/ssh-sftp/components/hosts/HostForm.schema";
import {
  type HostKeyChallenge,
  parseHostKeyChallenge,
} from "~/features/ssh-sftp/components/hosts/HostKeyPrompt";
import { describeError } from "~/lib/errors";
import * as ipc from "~/lib/ipc";
import { invalidateData } from "~/lib/query-client";
import type { SshKey } from "~/types";

export type HostTestFeedback =
  | { kind: "success"; detail: string }
  | { kind: "error"; detail: string }
  | null;

export function useHostTestConnection(
  keys: SshKey[],
  passphraseRef: RefObject<HTMLInputElement | null>,
  getValues: () => HostFormValues,
) {
  const { t } = useLingui();
  const [isTesting, setIsTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<HostTestFeedback>(null);
  const [hostKeyChallenge, setHostKeyChallenge] =
    useState<HostKeyChallenge | null>(null);
  const [trustingHostKey, setTrustingHostKey] = useState(false);
  const testRequest = useRef(0);

  function resetTestState() {
    testRequest.current += 1;
    setIsTesting(false);
    setTestFeedback(null);
    setHostKeyChallenge(null);
  }

  async function testConnection() {
    const values = getValues();
    const validation = createHostTestSchema(t).safeParse(values);
    if (!validation.success) {
      const msg = validation.error.issues[0]?.message ?? t`请填写必填字段`;
      setTestFeedback({ kind: "error", detail: msg });
      toast.error(msg);
      return;
    }
    const selectedKey = keys.find((key) => key.id === values.keyId);
    const passphrase = passphraseRef.current?.value ?? "";
    if (
      values.authType === "key" &&
      selectedKey?.hasPassphrase &&
      !passphrase
    ) {
      const msg = t`请输入密钥口令后再测试`;
      setTestFeedback({ kind: "error", detail: msg });
      toast.error(msg);
      return;
    }
    const request = ++testRequest.current;
    setIsTesting(true);
    setTestFeedback(null);
    try {
      const result = await ipc.sshTestConnection(
        hostFormValuesToInput(values),
        values.authType === "key" && passphrase ? passphrase : undefined,
      );
      if (testRequest.current !== request) return;
      const username = result.username;
      const target = username
        ? `${username}@${result.host}:${result.port}`
        : `${result.host}:${result.port}`;
      const home = result.home;
      const latency = result.latencyMs;
      const detail = t`${target} · 主目录 ${home} · 耗时 ${latency} 毫秒`;
      setTestFeedback({ kind: "success", detail });
      toast.success(t`连接成功`, { description: detail });
    } catch (error) {
      if (testRequest.current !== request) return;
      const challenge = parseHostKeyChallenge(error);
      if (challenge) {
        setHostKeyChallenge(challenge);
        return;
      }
      const detail = describeError(error, t);
      setTestFeedback({ kind: "error", detail });
      toast.error(t`连接失败`, { description: detail });
    } finally {
      if (testRequest.current === request) setIsTesting(false);
    }
  }

  async function trustAndRetest(challenge: HostKeyChallenge) {
    if (trustingHostKey) return;
    setTrustingHostKey(true);
    try {
      await ipc.sshKnownHostTrust({
        host: challenge.host,
        port: challenge.port,
        keyType: challenge.keyType,
        fingerprint: challenge.fingerprint,
        publicKey: challenge.publicKey,
      });
      void invalidateData(["ssh-known-hosts"]);
      setHostKeyChallenge(null);
      void testConnection();
    } catch (error) {
      toast.error(describeError(error, t));
    } finally {
      setTrustingHostKey(false);
    }
  }

  function cancelHostKey() {
    setHostKeyChallenge(null);
    setTestFeedback({ kind: "error", detail: t`已取消信任该主机密钥` });
  }

  return {
    isTesting,
    testFeedback,
    hostKeyChallenge,
    trustingHostKey,
    resetTestState,
    testConnection,
    trustAndRetest,
    cancelHostKey,
  };
}
