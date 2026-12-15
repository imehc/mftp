import { describe, expect, it } from "vitest";

import { parseHostKeyChallenge } from "./HostKeyPrompt";

describe("SSH 主机密钥挑战解析", () => {
  it("解析未知主机密钥错误", () => {
    const challenge = parseHostKeyChallenge({
      kind: "custom",
      code: "ssh:host_key_unknown",
      message: "SSH host key is not trusted yet",
      args: {
        host: "10.0.0.5",
        port: "22",
        keyType: "ssh-ed25519",
        fingerprint: "SHA256:abc123",
        publicKey: "AAAA",
      },
    });
    expect(challenge).toEqual({
      kind: "unknown",
      host: "10.0.0.5",
      port: 22,
      keyType: "ssh-ed25519",
      fingerprint: "SHA256:abc123",
      publicKey: "AAAA",
      expectedFingerprint: undefined,
      expectedKeyType: undefined,
    });
  });

  it("解析主机密钥变更错误并保留旧指纹信息", () => {
    const challenge = parseHostKeyChallenge({
      kind: "custom",
      code: "ssh:host_key_changed",
      message: "SSH host key has changed",
      args: {
        host: "example.com",
        port: "2222",
        keyType: "ssh-rsa",
        fingerprint: "SHA256:newfp",
        publicKey: "BBBB",
        expectedFingerprint: "SHA256:oldfp",
        expectedKeyType: "ssh-ed25519",
      },
    });
    expect(challenge?.kind).toBe("changed");
    expect(challenge?.expectedFingerprint).toBe("SHA256:oldfp");
    expect(challenge?.expectedKeyType).toBe("ssh-ed25519");
  });

  it("忽略无关错误或缺少必要字段的错误", () => {
    expect(
      parseHostKeyChallenge({
        kind: "custom",
        code: "ssh:session_not_found",
        message: "not found",
        args: {},
      }),
    ).toBeNull();
    expect(
      parseHostKeyChallenge({
        kind: "custom",
        code: "ssh:host_key_unknown",
        message: "missing",
        args: { host: "example.com", port: "0" },
      }),
    ).toBeNull();
  });
});
