import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ModuleId } from "~/lib/module-metadata";

/** 首页与工作台模块说明：补全全部模块的清晰用途，避免卡片大面积留白。 */
export const homeDescriptions: Partial<Record<ModuleId, ReactNode>> = {
  "ssh-sftp": <Trans>多标签终端、远端文件与系统监控</Trans>,
  "lan-transfer": <Trans>局域网互传、二维码与共享目录</Trans>,
  "agent-sessions": <Trans>浏览本机编程 Agent 会话记录</Trans>,
  crypto: <Trans>编码转换、摘要计算与 JWT 解析</Trans>,
  "media-compress": <Trans>压缩图片、视频与调整尺寸</Trans>,
  formatter: <Trans>格式化、校验与整理文本</Trans>,
  translation: <Trans>离线模型与多语言翻译</Trans>,
  vault: <Trans>整理本地账号与凭据</Trans>,
  todo: <Trans>按分类与优先级管理待办</Trans>,
  library: <Trans>离线阅读、收藏与 AI 译文</Trans>,
  music: <Trans>在线发现、离线缓存与歌单播放</Trans>,
  billiards: <Trans>自由球练习、人机与联机对战</Trans>,
  gomoku: <Trans>人机对弈与局域网房间</Trans>,
  go: <Trans>多种路数棋盘与历史回放</Trans>,
  reversi: <Trans>经典 8×8 翻转棋对局</Trans>,
  xiangqi: <Trans>楚河汉界棋盘与 AI 博弈</Trans>,
  chess: <Trans>标准国际象棋规则与回放</Trans>,
  junqi: <Trans>暗棋布阵与双人联机</Trans>,
  "magic-cube": <Trans>多阶三维魔方自由转动</Trans>,
  "sliding-puzzle": <Trans>经典数字滑块拼图挑战</Trans>,
};
