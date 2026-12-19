import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { translate } from "~/i18n/translate";

const literalSources = {
  ai: "HTTP / AI",
  http: "HTTP",
  ssh: "SSH",
  sftp: "SFTP",
  mcp: "MCP",
} as const;

const localizedSources: Record<string, MessageDescriptor> = {
  lan: msg`局域网`,
  music: msg`音乐`,
  updater: msg`更新`,
  todo: msg`待办`,
  vault: msg`密码本`,
  hosts: msg`主机`,
  poetry: msg`诗词库`,
  translation: msg`离线翻译`,
  data: msg`数据`,
  games: msg`游戏`,
  agent_sessions: msg`Agent 会话`,
  runtime: msg`运行时`,
};

const aiFilterSource = msg({
  comment: "历史日志的来源名称及筛选选项，包含 AI 服务配置与请求操作",
  message: "AI 服务",
});

export function logSource(source: string, localize = translate): string {
  if (source in literalSources) {
    return literalSources[source as keyof typeof literalSources];
  }
  const message = localizedSources[source];
  return message ? localize(message) : source;
}

export function logSourceLabels(localize = translate): Record<string, string> {
  return {
    ai: localize(aiFilterSource),
    lan: localize(localizedSources.lan),
    ssh: literalSources.ssh,
    sftp: literalSources.sftp,
    mcp: literalSources.mcp,
    music: localize(localizedSources.music),
    updater: localize(localizedSources.updater),
    todo: localize(localizedSources.todo),
    vault: localize(localizedSources.vault),
    hosts: localize(localizedSources.hosts),
    poetry: localize(localizedSources.poetry),
    translation: localize(localizedSources.translation),
    data: localize(localizedSources.data),
    games: localize(localizedSources.games),
    agent_sessions: localize(localizedSources.agent_sessions),
    runtime: localize(localizedSources.runtime),
  };
}
