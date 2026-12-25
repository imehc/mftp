import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { translate } from "~/i18n/translate";
import type { ActivityLog } from "~/types";

// 操作代码只用于查找；按来源区分同名操作，未知代码保留原文以兼容历史记录。
// lingui-set comment="活动日志中的操作名称，描述已发起的操作，不表示操作成功"
const actionMessages: Record<string, MessageDescriptor> = {
  "updater:android_check": msg({
    comment: "活动日志中的 Android 检查更新操作",
    message: "检查 Android 更新",
  }),
  "updater:android_manifest": msg({
    comment: "活动日志中的 Android 更新清单网络请求",
    message: "读取 Android 更新清单",
  }),
  "updater:android_download": msg({
    comment: "活动日志中的 Android 安装包下载操作",
    message: "下载 Android 更新包",
  }),
  "updater:android_install": msg`安装 Android 更新包`,
  "updater:android_install_settings": msg`设置 Android 安装权限`,
  "ai:ai_provider_create": msg`新增 AI 服务`,
  "ai:ai_provider_update": msg`更新 AI 服务`,
  "ai:ai_provider_delete": msg`删除 AI 服务`,
  "ai:ai_key_save": msg`保存 AI 密钥`,
  "ai:ai_key_delete": msg`删除 AI 密钥`,
  "ai:ai_model_save": msg`保存 AI 模型`,
  "ai:ai_model_delete": msg`删除 AI 模型`,
  "ai:ai_provider_activate": msg`启用 AI 服务`,
  "ai:ai_provider_select": msg({
    comment: "历史日志操作：选择某个 AI 服务使用的密钥与模型",
    message: "选择 AI 服务配置",
  }),
  "ai:ai_model_switch": msg`切换 AI 模型`,
  "ai:ai_streaming_update": msg`更新 AI 流式设置`,
  "ai:ai_provider_test": msg`测试 AI 服务`,
  "ai:ai_provider_test_streaming": msg`测试 AI 流式服务`,
  "ai:test": msg`测试 AI 服务`,
  "ai:testStreaming": msg`测试 AI 流式服务`,
  "ai:poetry_translation": msg`生成诗词译文`,
  "todo:create": msg`新增待办`,
  "todo:update": msg`更新待办`,
  "todo:delete": msg`删除待办`,
  "hosts:create": msg`新增主机`,
  "hosts:update": msg`更新主机`,
  "hosts:delete": msg`删除主机`,
  "hosts:reorder": msg`调整主机顺序`,
  "hosts:key_import": msg`导入 SSH 密钥`,
  "hosts:key_delete": msg`删除 SSH 密钥`,
  "vault:create": msg`新增密码条目`,
  "vault:update": msg`更新密码条目`,
  "vault:delete": msg`删除密码条目`,
  "vault:reorder": msg`调整密码条目顺序`,
  "ssh:connect": msg`连接主机`,
  "ssh:test_connection": msg`测试主机连接`,
  "ssh:open_shell": msg`打开终端`,
  "ssh:disconnect": msg`断开连接`,
  "ssh:shell_lifetime": msg`终端会话`,
  "ssh:ssh_system_stats": msg`读取系统监控`,
  "ssh:trust_host_key": msg`信任主机指纹`,
  "ssh:delete_known_host": msg`删除已知主机`,
  "sftp:sftp_home": msg`读取登录目录`,
  "sftp:sftp_start_dir": msg`解析起始目录`,
  "sftp:sftp_list": msg`列出目录`,
  "sftp:sftp_info": msg`读取文件信息`,
  "sftp:sftp_exists": msg`检查文件是否存在`,
  "sftp:mkdir": msg`新建文件夹`,
  "sftp:rename": msg`重命名文件`,
  "sftp:delete": msg`删除文件`,
  "sftp:download": msg`下载文件`,
  "sftp:upload": msg`上传文件`,
  "sftp:upload_dir": msg`上传文件夹`,
  "sftp:download_dir": msg`下载文件夹`,
  "sftp:cancel_transfer": msg`取消传输`,
  "sftp:pause_transfer": msg`暂停传输`,
  "sftp:resume_transfer": msg`继续传输`,
  "sftp:reset_connection": msg`重置文件传输连接`,
  "sftp:extract": msg`解压文件`,
  "sftp:rsync_local_status": msg`检查本地 rsync`,
  "sftp:rsync_capabilities": msg`探测远端 rsync`,
  "sftp:rsync_preview": msg`预览 rsync 同步`,
  "sftp:rsync_transfer": msg`执行 rsync 同步`,
  "data:export": msg`导出应用数据`,
  "data:import": msg`导入应用数据`,
  "games:create_room": msg`创建游戏房间`,
  "games:join_room": msg`加入游戏房间`,
  "games:leave_room": msg`离开游戏房间`,
  "games:create_party": msg`创建联机房间`,
  "games:join_party": msg`加入联机房间`,
  "games:resume_party": msg`重连联机房间`,
  "games:connect": msg`连接游戏房间`,
  "games:discover_connections": msg`探测局域网房间`,
  "games:send_frame": msg`发送房间消息`,
  "games:receive_frame": msg`接收房间消息`,
  "music:bilibili": msg`请求 Bilibili 接口`,
  "music:audioRange": msg`读取音频分段`,
  "music:audioDownload": msg`下载音频`,
  "music:artwork_search": msg`搜索专辑封面`,
  "music:artwork_fetch": msg`获取专辑封面`,
  "music:lyrics_search": msg`搜索歌词`,
  "music:cover_cache": msg`缓存媒体封面`,
  "mcp:http": msg`处理 MCP 请求`,
  "mcp:tools_list": msg`查看 MCP 工具目录`,
  "mcp:tools_call": msg`调用 MCP 工具`,
  "mcp:accept": msg`接收 MCP 连接`,
  "mcp:server": msg`MCP 服务异常`,
  "mcp:configure": msg`保存 MCP 配置`,
  "mcp:start": msg`启动 MCP 服务`,
  "mcp:stop": msg`停止 MCP 服务`,
  "mcp:credential_create": msg`创建 MCP 凭据`,
  "mcp:credential_update": msg`更新 MCP 凭据`,
  "mcp:credential_rotate": msg`轮换 MCP 凭据`,
  "mcp:credential_revoke": msg`吊销 MCP 凭据`,
  "translation:model_download": msg`下载翻译模型`,
  "translation:model_select": msg`切换翻译模型`,
  "translation:model_remove": msg`删除翻译模型`,
  "poetry:sync": msg`同步诗词库`,
  "poetry:import": msg`导入诗词库`,
  "poetry:cancel": msg`取消诗词同步`,
  "poetry:delete_collection": msg`删除诗词集`,
  "poetry:build_index": msg`调整全文索引`,
  "poetry:install": msg`安装注释库`,
  "poetry:delete": msg`删除注释库`,
  "poetry:import_translation_pack": msg`导入译文包`,
  "poetry:delete_translation_pack": msg`删除译文包`,
  "poetry:github_commit": msg`检查诗词库版本`,
  "poetry:github_tree": msg`获取诗词库目录`,
  "poetry:github_files": msg`下载诗词库文件`,
  "poetry:github_archive": msg`下载诗词库归档`,
  "lan:save_settings": msg`保存传输设置`,
  "lan:approve_auth": msg`批准访问申请`,
  "lan:reject_auth": msg`拒绝访问申请`,
  "lan:disconnect_device": msg`断开设备连接`,
  "lan:cancel_task": msg`取消传输任务`,
  "lan:start": msg`启动局域网传输`,
  "lan:stop": msg`停止局域网传输`,
  "lan:add_shared_dir": msg`添加共享目录`,
  "lan:delete_shared_dir": msg`删除共享目录`,
  "lan:add_trusted_device": msg`添加信任设备`,
  "lan:delete_trusted_device": msg`删除信任设备`,
  "lan:download": msg`下载文件`,
  "lan:upload": msg`上传文件`,
  "lan:upload_check": msg`检查上传状态`,
  "lan:download_head": msg`查看下载文件信息`,
  "lan:shares": msg`查看共享目录`,
  "lan:browse": msg`浏览共享文件`,
  "lan:request": msg`访问局域网服务`,
  "lan:authorize": msg`验证访问权限`,
  "lan:authorize_request": msg`申请访问权限`,
  "agent_sessions:session.archive": msg`归档会话`,
  "agent_sessions:session.unarchive": msg`取消归档`,
  "agent_sessions:session.delete": msg`删除会话`,
  "runtime:runtime": msg`运行时日志`,
  "runtime:selection-qa": msg`划词诊断追踪`,
};
// lingui-reset

export function logAction(
  log: Pick<ActivityLog, "source" | "requestType">,
  localize = translate,
): string {
  const message = actionMessages[`${log.source}:${log.requestType}`];
  return message ? localize(message) : log.requestType;
}

// lingui-set comment="活动日志的对象类型；历史记录未保存名称时，与对象标识一起显示"
const hostObject = msg({
  context: "单个对象",
  comment: "活动日志中的单台主机，区别于导航里的主机列表",
  message: "主机",
});

function objectKind(log: ActivityLog): MessageDescriptor | null {
  switch (log.source) {
    case "ai":
      return msg`AI 服务`;
    case "todo":
      return msg`待办事项`;
    case "hosts":
      if (log.requestType.startsWith("key_")) return msg`SSH 密钥`;
      return log.requestType === "reorder" ? msg`主机列表` : hostObject;
    case "vault":
      return log.requestType === "reorder" ? msg`密码本` : msg`密码条目`;
    case "ssh":
      if (
        log.requestType === "trust_host_key" ||
        log.requestType === "delete_known_host"
      ) {
        return msg`已知主机`;
      }
      return log.requestType === "connect" ||
        log.requestType === "test_connection"
        ? hostObject
        : msg`SSH 会话`;
    case "sftp":
      return ["cancel_transfer", "pause_transfer", "resume_transfer"].includes(
        log.requestType,
      )
        ? msg`传输任务`
        : msg`SFTP 会话`;
    case "data":
      return msg`应用数据`;
    case "games":
      return msg`游戏房间`;
    case "music":
      if (log.requestType === "lyrics_search") return msg`歌词`;
      if (
        log.requestType === "artwork_search" ||
        log.requestType === "artwork_fetch" ||
        log.requestType === "cover_cache"
      ) {
        return msg`封面`;
      }
      return msg`音乐`;
    case "mcp":
      return log.requestType.startsWith("credential_")
        ? msg`MCP 凭据`
        : msg`MCP 服务`;
    case "updater":
      return msg`应用更新`;
    case "translation":
      return msg`翻译模型`;
    case "agent_sessions":
      return msg`Agent 会话`;
    case "runtime":
      return msg`运行时`;
    case "poetry":
      if (log.requestType.includes("translation_pack")) return msg`译文包`;
      if (log.requestType === "delete_collection") return msg`诗词集`;
      if (log.requestType === "build_index") return msg`全文索引`;
      return msg`诗词库`;
    case "lan":
      switch (log.requestType) {
        case "save_settings":
          return msg`局域网传输设置`;
        case "approve_auth":
        case "reject_auth":
          return msg`访问申请`;
        case "cancel_task":
          return msg`传输任务`;
        case "add_shared_dir":
        case "delete_shared_dir":
          return msg`共享目录`;
        case "add_trusted_device":
        case "delete_trusted_device":
          return msg`信任设备`;
        case "start":
        case "stop":
          return msg`局域网传输服务`;
        default:
          return msg`访问设备`;
      }
    default:
      return null;
  }
}
// lingui-reset

const fileActions = new Set([
  "mkdir",
  "rename",
  "delete",
  "download",
  "upload",
  "upload_dir",
  "download_dir",
  "extract",
  "rsync_preview",
  "rsync_transfer",
]);

// 只缩短明确的 UUID / 哈希；文件路径、IP 地址和普通名称保持完整。
function shortIdentifier(value: string): string {
  const opaque =
    /^(?:[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}|[\da-f]{40}|[\da-f]{64})$/i;
  return opaque.test(value) ? `${value.slice(0, 8)}…` : value;
}

function gameRoomObject(raw: string): MessageDescriptor | null {
  const game = raw.replace(/\/online-v\d+$/, "");
  if (game === "gomoku") return msg`五子棋房间`;
  if (game === "xiangqi") return msg`中国象棋房间`;
  if (game === "reversi") return msg`黑白棋房间`;
  if (game === "go") return msg`围棋房间`;
  if (game === "chess") return msg`国际象棋房间`;
  if (game === "billiards") return msg`台球房间`;
  if (
    game === "junqi" ||
    /^junqi\/(open|hidden|flip)\/authority-v\d+$/.test(game)
  ) {
    return msg`陆战棋房间`;
  }
  return null;
}

export function logObject(log: ActivityLog, localize = translate): string {
  // 历史失败日志的 detail 可能是错误诊断，不能把它当作文件名或主机名。
  const detail = log.detail?.trim();
  const hasMetadata =
    log.error?.code !== "legacy:raw" && (log.result === "success" || log.error);
  if (
    detail &&
    hasMetadata &&
    log.source === "sftp" &&
    fileActions.has(log.requestType)
  ) {
    return detail;
  }
  if (
    detail &&
    hasMetadata &&
    log.source === "ssh" &&
    log.requestType === "connect"
  ) {
    return log.ip ? `${detail} · ${log.ip}` : detail;
  }

  if (log.source === "poetry" && log.ip === "annotations") {
    return localize(
      msg({
        comment: "活动日志对象：诗词的本地注释与赏析数据",
        message: "诗词注释库",
      }),
    );
  }
  if (
    log.source === "games" &&
    (log.requestType === "create_room" || log.requestType === "create_party")
  ) {
    const room = gameRoomObject(log.ip);
    if (room) return localize(room);
  }

  const kind = objectKind(log);
  if (!kind) return log.ip || "—";
  const label = localize(kind);
  return log.ip ? `${label} · ${shortIdentifier(log.ip)}` : label;
}
