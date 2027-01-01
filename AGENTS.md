# AGENTS.md

## 技术栈

- Tauri v2，支持桌面、Android、iOS；各端独立运行，不依赖另一端提供能力。
- 前端：React 19 + TypeScript + Vite + TanStack Router / Query + Zustand。
- UI：shadcn/ui + Tailwind v4；UI 动效用 `motion`（`motion/react`）+ CSS Tokens，画布/数值动画用 gsap，长列表用 `@tanstack/react-virtual`。
- 后端：Rust + ssh2/libssh2 + SQLite；IPC 类型由 Specta 生成。
- 包管理器：pnpm；国际化：Lingui；前端测试：Vitest。

## 目录结构

```text
src/
├── routes/          # 路由、守卫、参数转交，不写业务逻辑
├── features/        # 按功能组织页面、组件、hooks、store（含 command-palette、activity）
├── components/      # 跨功能组件；ui/ 为基础组件，workbench/ 为工作台共享原语，motion/ 为动效原语
├── lib/             # 公共 IPC、事件、错误、平台、模块元数据（module-metadata）等工具
├── store/           # 全局状态与偏好（含 dock-offset 浮层协同避让）
├── locales/         # 翻译源 messages.po
├── themes/          # 精调内置主题 presets.css
├── bindings.ts      # Rust/Specta 生成的 IPC 类型
├── types.ts         # 类型再导出门面
└── routeTree.gen.ts # 自动生成的路由树

src-tauri/src/
├── app/             # 命令注册、依赖装配、生命周期协调
├── modules/         # 按功能组织命令、模型、仓储和领域逻辑
├── core/            # 共用执行、诊断、日志、网络与资源管理
├── adapters/        # 平台与事件适配（含原生媒体控制、文件打开器）
├── error/           # 统一错误协议
└── storage/         # 数据库、迁移与静态凭据加密
```

## 编码规范

### 协作与文档边界

- 新功能、重构等非简单任务先分析架构、职责边界与影响范围，输出独立计划文档（方案、实施阶段、验证标准），经用户确认后分阶段实施并更新进度与验证结果；简单修正直接调整。
- 具体任务计划、进度与验收细节不写入 `AGENTS.md` 或 `README`；`README` 只记录职责、使用/构建方式、配置和兼容限制。
- 后续新增或发现需要长期遵守的规范，及时合并去重写入本文件，保持简洁。

### 前端布局、UI 与跨端一致

- 已适配桌面液态页面的新增密度、间距和组件修正必须同时满足桌面平台、液态材质及显式 `data-liquid-page`；页面入口复用 `LiquidPageScope`，Portal 通过所属页面上下文显式接入，不向未适配入口扩散。间距复用 16/12/8px 的 rem Token，组合栏不重复叠加纵向留白，具体见 [DESIGN.md](DESIGN.md) 的“桌面液态玻璃页面间距”。
- 液态玻璃下，删除记录、清空历史、移除已安装资源等删除类入口统一用 `Trash2` 警示色图标，复用 `destructive` 并与同排图标按钮等高，保留可访问名称和确认流程。清空临时输入与关闭不属于删除类，详见 [DESIGN.md](DESIGN.md) 的“动作图标与颜色”。
- 已接入页面的主工具栏通过 `data-liquid-toolbar`（共享标题的 `liquidToolbar` 默认关闭）接入：40px/14px，独立图标等宽高；正文小操作 32px。主栏动作组 40/32px、留白 4px，正文紧凑组 32/28px、留白 2px，仅一层玻璃。精细指针窄桌面仍 40px，粗指针主栏 2.75rem；显示比例按系统/90%/110% 检查。搜索内部动作和 Portal 不继承主栏密度；SSH/SFTP 右侧保留专用密度，移动端、其他材质与未适配页面保持原样。
- UI 遵循 [DESIGN.md](DESIGN.md) 的**冷静工程风与紧凑克制**原则：优先复用 `components/workbench/`（`SurfacePanel`、`HairlineList`、`PropertyRow`、`CaptureLine`、`SplitWorkbench`、`StateView`、`InlineErrorBanner`）与 `Button variant="soft"`，行内轻编辑用 `Input/Textarea variant="quiet"`；弹窗、弹层与页面外壳（`DialogContent`、`AlertDialogContent`、`DialogLayoutContent`、`SheetContent`、`PopoverContent`、`SelectContent`、`DropdownMenuContent`、`ContextMenuContent`、`AppPageLayout`）默认启用 `adaptiveDensity = true`，`Button` 不写内联 `minWidth/minHeight`，表单校验错误只用 `FieldError`（由 `tests/checks/ui-guardrails.test.mjs` 与 `form-error-semantics.test.mjs` 守卫）。
- 页面标题栏统一复用 `ToolPageHeader`（全页仅保留此一处 `<h1>`），桌面侧栏可见时隐藏默认“返回首页”箭头；底部导航与全局浮层（`BottomNavigationMobile`、`MiniPlayer`、`TransferDock`、`Toaster`）统一通过 `src/store/dock-offset.ts`（`useDockOffsetStore`）协同避让，桌面端 `TransferDock` 与 `Toaster` 共用宽度与边距常量；自动保存等常规后台成功态默认静默。
- 模块元数据统一在 `src/lib/module-metadata.ts` 声明 `domain`、`tool` 与 `platforms` 作为单一真相源，桌面侧栏、概览页、命令面板与平台守卫均从此推导；避免在多处重复维护模块或设置面板白名单。
- 性能与按需加载：`src/App.css` 仅静态 `@import` Geist / Geist Mono，可选中文字体经 `@font-face` 按需触发；路由启用 `defaultPreload: "intent"`，非首屏浮层（`MiniPlayer`、`SidebarMiniPlayer`、`TransferDock`、`CommandPalette`）保持懒加载；动效统一处理 `prefers-reduced-motion`（`MotionProvider` 全局启用 `<MotionConfig reducedMotion="user">`，JS 侧复用 `src/lib/motion.ts`，`vendor-motion` 不进入划词辅助窗）。
- 外观单一真相源与多窗口同步：主窗口与辅助桌面 WebView（如划词翻译浮窗）统一经 `src/lib/initial-appearance.ts` 恢复与应用明暗模式、主题、材质、中文字体和显示比例；辅助窗口须同时监听跨窗口外观事件（`listenSelectionAppearance`）、`storage` 与 `prefers-color-scheme`。
- 组件与材质扩展优先复用现有组件、变体及共享材质桥接；确有缺口再按固定版本的上游 skill 组合视觉原语，新增组件同样遵守 [DESIGN.md](DESIGN.md) 的组件约束。玻璃模式下侧栏、应用内标题与各页主区域共用主窗口背景。桌面液态页接入共享极光色场，同排同级按钮统一材质和取样范围，面板标记只放在实际面板上。专属样式与动效仅在对应模式生效，其他主题原有的 UI、布局与交互不得受影响，切换材质须完整还原并对照改动前基线验证；按钮、Tooltip 等交互调整仅限用户明确指定的范围。
- 液态玻璃当前只适配桌面端（macOS、Windows、Linux）。窄桌面以原生最小 880×560 逻辑像素为界；Windows/Linux 首行复用 `data-window-toolbar` 和外壳 138×44 逻辑像素安全区，不随应用比例缩小、不在页面复制常量。必要时搜索收缩、动作换行或整组移至控制区下方，保留拖动和焦点绘制空间。系统 DPI 与应用比例分开验收，未实测原生窗口不标记通过。
- Tooltip 的 `liquidMode` 默认 `off`；已适配桌面液态页中含义不直观的纯图标操作可显式 `essential`，首次悬停 500ms，保留键盘打开、Esc 与可访问名称，移除本范围重复原生 `title`。有文字动作不重复提示；其他材质及未接入页面保持原有提示行为。
- 液态控件按语义统一圆角与比例，单行胶囊、菜单、选框、内容面板、居中弹窗与贴边抽屉保留各自层级；图标、文字行高与宿主圆角随 rem 缩放，边框、状态和焦点反馈复用共享材质，具体刻度见 [DESIGN.md](DESIGN.md) 的“形态与比例”。
- 液态首帧以实际绘制就绪为准，复用共享预加载与就绪协议；设置页复用 `SettingsMaterialBoundary`，不在业务页重复实现定时显隐。准备、降级与连续帧验收遵循 [DESIGN.md](DESIGN.md) 的“首帧与稳定展示”，适配器信号与生命周期见 [UPSTREAM.md](src/components/liquid-glass/UPSTREAM.md)。
- 设置页滚动材质复用 `SettingsScrollArea` / `useSettingsScroll`，正文实际延伸到固定栏后方；仅对应固定栏存在时启用该侧透明渐变模糊，无固定底栏不加底部模糊。外页负责纵滚，表格只承接必要横滚，避免玻璃画布引入内层纵滚；强度、留白与清理规则见 [DESIGN.md](DESIGN.md) 的“滚动边缘与固定栏”。
- 纯文本剪贴板读写统一复用 `src/lib/clipboard.ts`（`copyPlainText` / `CopyButton` / `useCopyFeedback`）。所有主题下，复制目标唯一且无歧义时统一写「复制」，多个目标需区分时在文案或图标的可访问名称中标明对象。中文输入法回车/快捷键处理须守卫 `event.nativeEvent.isComposing || event.key === "Process"`。
- 平台不可用的功能实现、依赖和独占资源须在构建时排除并校验目标产物；平台能力与响应式布局分开判断，共享资源与数据迁移按实际依赖保留。
- 媒体处理的文件拖放仅桌面端启用，提示统一为「拖放文件到此处或选择文件」；移动端只通过按钮选择文件，不注册拖放监听。
- 连续浏览的分页列表复用 `ScrollLoadTrigger`，忙碌、末页和错误时停止自动加载，失败显式重试，筛选或数据代次变化丢弃旧响应。
- 划词翻译只接受本次操作确认的有效文字选区；空白、非文字对象和残留选区不触发，不凭拖动手势、控件角色或剪贴板字符串兜底。

- 已接入桌面液态页的按钮尺寸依据稳定 data-ui-control、data-size 和区域归属，不能依赖 data-slot、画布存在或绘制状态；asChild、Tooltip、关闭、禁用及加载必须同高。管理标题动作 40px/14px/16px 图标，正文小动作 32px/13px/14px 图标；字号行高和圆角使用 rem。管理面板同级动作共用装饰色场，按钮和 Select 不叠加不透明白色底板。
- 已接入页面的 Dialog/AlertDialog/Sheet Portal 复用共享实际绘制交接；在最终布局位置准备后播放原入场，模块装载完成不等于绘制就绪。准备及降级不重挂业务字段，失败保持静态，不接受迟到材质；Portal 安全区复用外壳发布的变量，不复制系统尺寸。
- 液态控件的 hover、按压回弹与焦点外沿由容器预留绘制空间，弹窗正文与二级菜单复用共享绘制留白；固定工具栏、内容滚动及 Popup Portal 各守边界，避免逐控件关闭动效或按透明画布尺寸扩大布局，具体见 [DESIGN.md](DESIGN.md) 的“交互绘制空间”。

### 小游戏规范

- 仅需三维立体视角或三维旋转表现的功能（魔方、3D 台球、立体国际象棋）可使用 Three.js；其余平面棋盘优先复用 PixiJS，通过纹理、光影和动画表达实体感。
- 当前仅接入本地、电脑和远端玩家；后续 AI 接入统一由共享 AI 配置/协议层管理，不按模型名称或提供方域名写请求特例。
- 对局按座位配置 `local` / `computer` / `remote`，通过 `GameDefinition.observe` / `outcome` 提供座位观察与通用结果，页面经 `MatchHandle` 操作；权威状态与历史只留在引擎及存档/协议边界，联机输入座位由已验证成员决定，私有观察定向发送，恢复凭据仅留后端且重连轮换绑定原座位，旧代次丢弃、不自动重放。
- 公共外壳与组件统一复用 `src/features/games/engine/ui/`：`BoardGameHeader`（`match`/`puzzle`/`replay`，右侧固定顺序：局内动作 → `GameInfoPopover` → `GameHelpDialog` → 更多；悔棋放标题栏右上角、翻转棋盘等视角操作进更多菜单）、`GameMatchDisplay`（本方贴左、手数/杆数居中、对方贴右，右侧状态与恢复位于身份前且不随回合换边）、`GameThinkingIndicator`、`LightNotice`、`GameRestoreDialog`（关闭保留存档、丢弃二次确认）及 `GameHistory`（清空二次确认）。
- 回放只从已结束历史进入，复用真实舞台的只读适配；录制位于规则或已验证协议边界，保留原始操作时间（台球不重复计轨迹时间，缺失时间沿用兼容间隔并标注），隐藏信息按当时获准观察保存，回放不发出对局动作、不运行电脑策略、不写新结果。

### 状态、IPC、错误与执行日志

- 可缓存的后端读取由 TanStack Query 持有唯一响应（带进度事件的查询复用 `src/lib/progress-query.ts`），查询 key 包含完整资源身份；Zustand 保留偏好、草稿和运行期准入。密码、token、配对码、临时访问 URL、原始文件字节和原生句柄不得进入 Query/Mutation 缓存。写操作、认证、流式任务和 worker 生命周期显式控制，写后失效覆盖源/目标资源，迟到写回核对数据分区与运行期代次。
- IPC 统一走 `src/lib/ipc.ts`，事件统一走 `src/lib/events.ts`；契约在 Rust 定义并经 Specta 生成 `src/bindings.ts`（变更后运行 `pnpm bindings:generate`），开发类型含全平台命令，应用注册表按目标裁剪。
- Tauri 核心与官方插件的前端包和 Rust crate 保持相同主次版本；升级时同步检查 `pnpm-lock.yaml` 与 `Cargo.lock` 并运行 `pnpm check:tauri`。
- 新功能沿用统一注册入口：前端接入路由、模块元数据和平台守卫；后端在 `app/registry` 登记命令与事件类型、同步 `command_baseline.txt` 并由 `app/services.rs` 装配。
- 错误统一为 `AppError { kind, code, message, args }`，全链路按 `kind`/`code` 判断；React 组件用 `describeError(error, t)`（`t` 来自 `useLingui()`）。业务错误用英文诊断，展示文案走 Lingui；新增面向用户的 `external` 错误码须同步在 `src/lib/errors/messages.ts` 登记本地化文案；`reqwest::Error` 不得直接 `.to_string()` 透传 URL/查询参数。
- 与外部交互（含主动调用及 LAN/游戏房间/MCP 等入站或对等连接）且协议边界由我们实现的功能，统一接入 `core/diagnostics` + `core/logging` 执行日志，在实际执行边界采集请求、参数/命令、结果与原始错误，按 `operationId` 关联；第三方库未暴露边界时不伪造日志。
- 执行日志为进程内唯一作用域、统一写入 app 专属日志目录的 JSONL 文件（单 writer 异步追加、按天与容量轮转，默认 7 天 / 100 MiB），在独立 `/activity` 页以 `diagnostics://activity` 事件驱动分页重读；列表只读摘要投影，详情经 `logs_detail` 按 ID 重建；手动清空统一清理文件与内存投影且不影响在途任务。
- 执行日志仅对密钥、密码、token、私钥、认证头等凭据在入缓冲前脱敏，明确标注脱敏、截断和未采集内容；采集有界且失败不得影响业务或阻塞传输，释放锁后再通知监听者，不默认录制交互终端逐键输入或文件内容。

### 后端、安全与工程质量

- 阻塞工作放后端 blocking 管道；异步处理竞态、取消和清理，任务完成以实际 worker 退出为准。
- 数据迁移须版本化、幂等并保留用户数据；reset 与任务互斥并保留有效迁移标志；SQL 全参数化；归档解压必须校验条目类型并拒绝路径穿越。
- 敏感凭据（`vault_entries.password`、`hosts.password`、`ssh_keys.private_key`）统一经 `storage/secrets.rs`（系统 Keyring/Keystore 托管 DEK + `ChaCha20-Poly1305`，`enc:v1:` 前缀）透明静态加密并经通用 CAS 逻辑平滑升级旧明文；SSH 握手后、认证前经 `KnownHostsRepository`（TOFU）校验指纹；文件选择/保存对话框由 Rust `filesystem_pick_files` / `filesystem_save_file` 执行并仅授予会话级 `fs:scope`。
- 原生媒体控制（`src-tauri/src/adapters/music/` 与 `src-tauri/plugins/native-music/`）：macOS 经 `MusicNowPlaying.m` 将 AppKit / MediaPlayer 调用派发到主队列并禁用快进/快退按钮；Windows/Linux 使用 `souvlaki`（构建时仅限 Win/Linux，排除 macOS）并处理 `Raise` 唤起主窗口；全端同步 `QueueCapabilities`，桌面封面经 `artwork.rs` 规范化为有界本地 JPEG 缓存。
- 优先复用现有组件、工具和依赖，避免重复抽象；前端导入超过两层 `../` 时优先使用 `~/` 别名；TS/TSX/Rust 文件最多 600 行（`components/ui/`、`bindings.ts`、`routeTree.gen.ts` 除外）；前端注释用中文，Rust 注释用英文。
- 功能目录（`src/features/<feature>`、`src-tauri/src/modules/<module>`）体量较小时保持扁平；顶层文件超过约 25 个且跨多个子域时，顶层保留页面、契约入口与共享状态，其余按单层业务子域归类。
- 用户可见文案全部走 Lingui，提交 `messages.po`；改动后运行 `pnpm run i18n:extract && pnpm run i18n:compile && pnpm build`。
- 本地维护的 `components/ui` 纳入 ESLint/Prettier；前端函数体、类/类型声明、测试块间统一空一行（`pnpm lint:fix` 修复）；前端测试 `describe`/`it`/`test` 标题统一用中文；前端测试与源码同目录，Rust 测试放独立文件，工程检查放 `tests/checks/`，构建维护工具放 `scripts/`。
- 修改后运行相关构建、lint 和定向测试，并清理本项目在系统临时目录创建的临时产物、脚本与进程（不误删并行任务文件）。

## 提交规范

- 改动必须在独立分支提交，禁止直接在主分支提交；开始提交前先核对分支。
- 提交前须确保改动涉及的格式与静态检查通过后再 commit：前端通过 `pnpm lint` 与 `pnpm format:check`；Rust 通过 `cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check` 与 `cargo clippy --manifest-path src-tauri/Cargo.toml --locked --lib -- -D warnings`（含测试改动时一并检查 `--tests`）。
- 完成改动后不自动提交，先向用户呈现改动摘要并等待确认后再 commit；只提交不推送，推送需明确要求；半成品只暂存不提交，按主题拆分提交，只涉及本次改动文件。
- 提交标题须符合 `type: emoji 中文简述`（不使用 scope，支持 `!` 破坏性标记；type 为 `feat`/`fix`/`perf`/`refactor`/`docs`/`test`/`build`/`ci`/`style`/`chore`/`revert`，emoji 与 `commitlint.config.mjs` 对应，可用 `pnpm commit` 生成），除非要求否则不写测试/构建通过结果。

## 禁止行为

- 禁止用 npm/yarn，禁止手改生成物或在前端另写 IPC 契约；不手改 `src/types.ts`，不提交 `src/locales/**/messages.ts`。
- React Compiler 已启用，禁止常规手写 `useMemo` / `useCallback` / `memo`；特殊优化须说明依据。
- 禁止 Rust 生产路径使用 `.unwrap()`、`.expect()`、`panic!`，禁止日志或错误泄露密钥、口令、token。
- 禁止按错误文案判断类别、将结构化错误转成字符串传递，或把查询失败当作数据不存在。
- 禁止失败回滚误删已有资源、擅自删除用户文件，或以破坏性操作掩盖清理失败；破坏性测试使用隔离数据。
- 禁止自动重放认证或写操作；AI 服务密钥只能覆盖、不回显，不进入公开快照，关闭或切页清理密钥输入。
- 禁止覆盖或回退他人的未提交改动。
- 真机测试须先列计划并获用户确认；确认前禁止自行安装、启动或操作设备验收。
- 验收构建须隔离应用数据和凭据；普通自动化测试禁止访问真实系统凭据。
- 禁止把构建通过或浏览器模拟当作原生/真实后端验收；未测不得标记通过。
