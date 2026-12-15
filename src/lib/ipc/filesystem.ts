import { commands, type FilePickDialogOptions } from "~/bindings";

// ---- 原生文件选择/保存对话框（由 Rust 侧对对话框真实返回路径授予会话级 fs:scope） ----
export const filesystemPickFiles = (options: FilePickDialogOptions) =>
  commands.filesystemPickFiles(options);

export const filesystemSaveFile = (title?: string, defaultPath?: string) =>
  commands.filesystemSaveFile(title ?? null, defaultPath ?? null);
