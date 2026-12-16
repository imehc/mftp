import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** 兼容后端现有阶段文本，在展示时翻译，语言切换无需重建任务。 */
export const transferPhases: Record<string, MessageDescriptor> = {
  准备中: msg({ comment: "File transfer execution stage", message: "准备中" }),
  上传中: msg({ comment: "File transfer execution stage", message: "上传中" }),
  下载中: msg({ comment: "File transfer execution stage", message: "下载中" }),
  扫描中: msg({ comment: "File transfer execution stage", message: "扫描中" }),
  扫描文件中: msg({
    comment: "File transfer execution stage",
    message: "扫描文件中",
  }),
  压缩中: msg({ comment: "File transfer execution stage", message: "压缩中" }),
  创建目录中: msg({
    comment: "File transfer execution stage",
    message: "创建目录中",
  }),
  上传文件夹中: msg({
    comment: "File transfer execution stage",
    message: "上传文件夹中",
  }),
  下载文件夹中: msg({
    comment: "File transfer execution stage",
    message: "下载文件夹中",
  }),
  上传压缩包中: msg({
    comment: "File transfer execution stage",
    message: "上传压缩包中",
  }),
  下载压缩包中: msg({
    comment: "File transfer execution stage",
    message: "下载压缩包中",
  }),
  远端解压中: msg({
    comment: "File transfer execution stage",
    message: "远端解压中",
  }),
  本地解压中: msg({
    comment: "File transfer execution stage",
    message: "本地解压中",
  }),
  确认远端解压结果: msg({
    comment: "File transfer execution stage",
    message: "确认远端解压结果",
  }),
  远端删除中: msg({
    comment: "File transfer execution stage",
    message: "远端删除中",
  }),
  已暂停: msg({ comment: "File transfer execution stage", message: "已暂停" }),
  正在取消: msg({
    comment: "File transfer execution stage",
    message: "正在取消",
  }),
  继续传输中: msg({
    comment: "File transfer execution stage",
    message: "继续传输中",
  }),
  "停止失败，等待任务退出": msg({
    comment: "File transfer execution stage",
    message: "停止失败，等待任务退出",
  }),
  完成: msg({
    comment: "Status of a successfully completed transfer",
    message: "完成",
  }),
  失败: msg({ comment: "Status of a failed transfer", message: "失败" }),
  已取消: msg({ comment: "File transfer execution stage", message: "已取消" }),
};
