# mftp

[English](README.md) · 简体中文

mftp 是一款基于 Tauri v2 和 Rust 的跨平台 SSH 终端、SFTP 文件管理与本地工具应用，各端使用原生后端独立运行。

## 下载

在 [GitHub Releases](https://github.com/imehc/mftp/releases/latest) 下载 macOS 安装镜像、Windows 安装程序、Linux AppImage 或 DEB 包，以及 Android APK。发布的 Android APK 适用于 ARM64 设备，要求 Android 9 或更新版本。iOS 可按 [iOS 构建指南](docs/ios.md) 自行构建。

macOS 可能将未签名的下载提示为已损坏。确认来源可信、并将应用移至「应用程序」后，可移除隔离属性。

```bash
xattr -dr com.apple.quarantine /Applications/mftp.app
```

更新或重新构建后若划词翻译的辅助功能权限失效，可重置后重新授权：

```bash
tccutil reset Accessibility com.imehc.mftp
```

重新打开 mftp，在翻译设置中启用划词翻译，并在 **系统设置 → 隐私与安全性 → 辅助功能** 中勾选 `mftp`。

## 功能

| 功能           | 用途                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------- |
| SSH 终端       | 管理主机、密钥与已知主机指纹（TOFU），打开多个交互式 SSH 标签页，监控远端系统。                                  |
| SFTP 文件管理  | 浏览、预览、上传、下载和移动文件及目录，支持解压和传输冲突处理。                                                 |
| 局域网传输     | 在本地网络收发文件，支持浏览器访问、二维码、共享目录及设备权限。                                                 |
| 媒体与数据工具 | 压缩图片和视频、调整图片尺寸、校验和格式化 JSON、计算 SHA 摘要、解析 JWT 及 Base64/URL/Hex 编解码。              |
| 密码本与待办   | 基于系统钥匙串/凭据库加密存储账号密码，按分类和优先级管理计划事项，并在待办备注中编辑图文。                      |
| 翻译与古诗词   | 离线模型翻译（macOS/Windows 支持桌面划词翻译浮窗），离线阅读与检索古诗词合集，或通过自配 AI 服务翻译与修订译文。 |
| 音乐           | 搜索和播放 B 站音频，支持收藏、歌单、下载及歌词匹配。                                                            |
| Agent 会话     | 在 macOS 浏览 Claude Code、Codex、OpenCode 等工具的本机会话记录。                                                |
| 本机 MCP 服务  | 为可信的本机 MCP 客户端授予待办读取、写入或删除权限。客户端通过 Streamable HTTP 和 Bearer 认证连接。             |
| 小游戏         | 支持台球、五子棋、黑白棋、围棋、中国象棋、国际象棋、军棋、魔方和滑块拼图。练习、人机和房间对局按游戏提供。       |

应用还提供活动日志和按模块分区的数据导入导出（包含密码本或主机数据时默认开启加密）。

### 平台差异

| 功能                                | macOS | Windows | Linux | Android | iOS |
| ----------------------------------- | ----- | ------- | ----- | ------- | --- |
| SSH/SFTP、日常工具、诗词和小游戏    | ✓     | ✓       | ✓     | ✓       | ✓   |
| 局域网传输、本机 MCP 服务和开机自启 | ✓     | ✓       | ✓     | —       | —   |
| 应用内更新                          | ✓     | ✓       | ✓     | ✓       | —   |
| rsync 集成                          | ✓     | —       | ✓     | —       | —   |
| 本机 Agent 会话查看器               | ✓     | —       | —     | —       | —   |

各平台包含的模块以[平台能力清单](config/platform-capabilities.json)为准。小游戏房间和局域网传输分别管理。

## 从源码构建

准备 Node.js 22、[package.json](package.json) 固定版本的 pnpm、稳定版 Rust、CMake，以及目标平台的 [Tauri 构建依赖](https://v2.tauri.app/start/prerequisites/)。

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
pnpm tauri build
```

Tauri 包装命令在开发和构建前会准备固定版本的原生翻译引擎源码。直接调用 Cargo 前，先运行 `pnpm translation:prepare`。只构建前端可运行 `pnpm build`。移动端工具链、签名和构建命令见 [Android](docs/android.md) 和 [iOS](docs/ios.md) 指南。

### 平台注意事项

- macOS 26 及以上的 Finder 和 Dock 使用原生明暗图标资源，旧版 macOS 使用静态 ICNS。构建 macOS 安装包需要 Xcode 26 或更新版本，打包流程在签名前编译 `public/` 下的两张图标源图。
- Windows MSI 和 NSIS 安装包使用静态 ICO。Linux 同样使用静态系统图标。应用内图标随应用主题切换。
- Android 使用系统信任和证书吊销校验。明文流量只允许访问上游 CRL 域名和回环地址。升级 `rustls-platform-verifier` 时，更新 `scripts/android-network-security.mjs` 中的版本和 SHA-256，再运行 `pnpm android:network-security` 重新生成策略。普通构建使用仓库内的策略，Gradle 按 Cargo 解析出的版本选择匹配的 Android 构件。

## 项目结构

原生后端采用 Tauri v2、Rust、ssh2/libssh2 和 SQLite。前端采用启用 React Compiler 的 React 19、TypeScript、Vite、TanStack Router 和 Query、Zustand、shadcn/ui、Tailwind CSS v4 及 Lingui。

- [`src/routes/`](src/routes/) 定义路由与守卫，[`src/features/`](src/features/) 按功能组织代码。公共组件和工具位于 [`src/components/`](src/components/) 和 [`src/lib/`](src/lib/)。
- [`src-tauri/src/`](src-tauri/src/) 包含命令注册、原生模块、平台适配和数据库迁移。Specta 从 Rust IPC 契约生成 [`src/bindings.ts`](src/bindings.ts)。
- [`scripts/`](scripts/) 存放构建和维护命令，[`docs/`](docs/) 存放平台指南。
- 设计规范见 [DESIGN.md](DESIGN.md)，页面设计稿见 [Figma](https://www.figma.com/design/X942gubNPyiCdORV2roVR4?node-id=3-2)。

## 许可证

[MIT](LICENSE)
