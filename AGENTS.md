# AGENTS.md

## 技术栈

- Tauri v2，支持桌面、Android、iOS；各端独立运行，不依赖另一端提供能力。
- 前端：React 19 + TypeScript + Vite + TanStack Router / Query + Zustand。
- UI：shadcn/ui + Tailwind v4；动画用 gsap，长列表用 `@tanstack/react-virtual`。
- 后端：Rust + ssh2/libssh2 + SQLite；IPC 类型由 Specta 生成。
- 包管理器：pnpm；国际化：Lingui；前端测试：Vitest。

## 目录结构

```text
src/
├── routes/          # 路由、守卫、参数转交，不写业务逻辑
├── features/        # 按功能组织页面、组件、hooks、store（含 command-palette 全局命令中枢）
├── components/      # 跨功能组件；ui/ 为基础组件，workbench/ 为工作台共享原语
├── lib/             # 公共 IPC、事件、错误、平台、模块元数据（module-metadata）等工具
├── store/           # 全局状态与偏好
├── locales/         # 翻译源 messages.po
├── themes/          # 精调内置主题 presets.css
├── bindings.ts      # Rust/Specta 生成的 IPC 类型
├── types.ts         # 类型再导出门面
└── routeTree.gen.ts # 自动生成的路由树

src-tauri/src/
├── app/             # 命令注册、依赖装配、生命周期协调
├── modules/         # 按功能组织命令、模型、仓储和领域逻辑
├── core/            # 共用执行与资源管理
├── adapters/        # 平台与事件适配
├── error/           # 统一错误协议
└── storage/         # 数据库与迁移
```

## 编码规范

- 新功能、重构等非简单任务，先分析项目架构、职责边界与影响范围，输出独立计划文档（方案、实施阶段、验证标准），经用户确认后分阶段实施；每阶段更新进度、验证结果与剩余事项。
- 简单修正可直接调整，无需计划文档或分阶段；具体任务计划、进度与实现细节不写入 AGENTS.md。
- README 只记录项目或模块的职责、使用/构建方式、配置和兼容限制；任务方案、实施进度、测试结果及手动验收步骤放独立文档。
- 优先复用现有组件、工具和依赖，按职责拆分，避免重复抽象。
- 划词翻译只接受本次操作确认的有效文字选区；空白、非文字对象和残留选区不触发，不能仅凭拖动手势、控件角色或剪贴板字符串执行复制兜底。
- 小游戏当前仅接入本地、电脑和远端玩家；后续 AI 接入不得按模型名称或提供方域名写请求特例，模型能力与参数统一由共享 AI 配置/协议层管理。
- 不需要真正三维空间交互的功能禁止使用 Three.js；平面小游戏优先复用 PixiJS，通过纹理、光影和动画表达实体感。魔方等确需三维旋转的功能可使用 Three.js。
- 小游戏短暂反馈统一复用 `LightNotice`，在游戏区域顶部显示并跟随主题，不占棋盘布局；需用户操作的确认和错误恢复保留对应组件。历史记录统一复用 `GameHistory` 的台球式紧凑布局，清空需二次确认。
- 小游戏悔棋/撤销统一放右上角标题栏，移动端次要动作与完整信息收进已有更多菜单，核心状态保持单行且不重复；正常存档恢复统一复用 `GameRestoreDialog`，关闭保留存档，丢弃需二次确认。
- 对局核心状态复用 `GameMatchDisplay`：本方贴左、手数/杆数居中、对方贴右，右侧状态和恢复动作位于身份之前，不随回合/视角换边；电脑思考复用 `GameThinkingIndicator`，短暂反馈走 `LightNotice`，需用户操作的错误恢复保留对应组件。单人谜题及台球练习保留现有结构，具体布局遵循 DESIGN.md。
- 对局按座位配置 `local` / `computer` / `remote`。游戏通过 `GameDefinition.observe` / `outcome` 提供座位观察和通用结果；控制器、渲染、本地输入及表现数据只使用允许该座位看到的内容，页面通过 `MatchHandle` 操作。权威规则状态和历史只留在引擎与明确的存档/协议边界，不进入公开会话快照；联机输入的座位由已验证成员身份决定。私有观察只定向发送；恢复凭据仅留后端，重连轮换并绑定原座位，旧对局/连接代次丢弃，恢复不自动重放动作。
- 小游戏标题栏统一复用 `BoardGameHeader`（对局用 `match`，单人谜题用 `puzzle`，历史回放用 `replay`），右侧顺序固定为局内动作 → 游戏信息 → 玩法说明 → 更多；玩法说明复用 `GameHelpDialog`（`CircleHelp`、「{游戏名}玩法」、分节结构），游戏信息复用 `GameInfoPopover`（`Info`），翻转棋盘等视角操作只进更多菜单。新增小游戏须按此接入，不另写标题栏或帮助弹窗。
- 小游戏回放只从已结束历史进入，复用真实舞台的只读适配；录制位于规则或已验证协议边界，独立于页面和动画生命周期。有效操作保存实际时间，1× 保留原始间隔，台球等待与实际轨迹不重复计时；缺失时间不推算，沿用兼容间隔并明确标注。隐藏信息按历史时点的获准观察保存，台球保存实际轨迹；回放不得发出对局动作、运行电脑策略或写入新的结果。旧记录缺少步骤时保留摘要，不伪造完整回放。
- 平台不可用的功能实现、依赖和独占资源须在构建时排除，并检查目标产物；平台能力与响应式布局分开判断，共享资源及数据迁移按实际依赖保留。
- 媒体处理的文件拖放仅桌面端启用，提示统一为「拖放文件到此处或选择文件」；移动端只通过按钮选择文件，不注册拖放监听，也不因宽屏展示拖放提示。
- 连续浏览的分页列表复用共享触底加载入口，按批追加并保留阅读位置；忙碌、末页和错误时停止自动加载，失败显式重试，筛选或数据代次变化丢弃旧响应。
- 前端模块导入超过两层 `../` 时优先使用已配置的 `~/` 别名；同目录或就近文件可保留相对导入。
- UI 遵循 [DESIGN.md](DESIGN.md) 的**冷静工程风与紧凑克制**原则：优先复用 `components/workbench/`（`SurfacePanel`、`HairlineList`、`PropertyRow`、`CaptureLine`、`SplitWorkbench`、`StateView`、`InlineErrorBanner`）与 `Button variant="soft"`，行内轻编辑用 `Input/Textarea variant="quiet"`；弹窗与页面外壳（`DialogContent`、`AlertDialogContent`、`DialogLayoutContent`、`SheetContent`、`AppPageLayout`）默认启用 `adaptiveDensity = true`，`Button` 不写内联 `minWidth/minHeight`，表单校验错误只用 `FieldError`（由 `tests/checks/ui-guardrails.test.mjs` 与 `form-error-semantics.test.mjs` 守卫）。功能完成前按 DESIGN.md 核对间距、主题、无障碍、多语言、减动效与双端响应。
- 页面标题栏统一复用 `ToolPageHeader`（全页仅保留此一处 `<h1>`），桌面端侧栏可见时隐藏默认“返回首页”箭头；底部导航与全局浮层（`BottomNavigationMobile`、`MiniPlayer`、`TransferDock`、`Toaster`）统一通过 `useDockOffsetStore`（`bottomNavHeight` / `miniPlayerHeight` / `offset`）协同避让，桌面端 `TransferDock` 与 `Toaster` 共用宽度与边距常量，不硬编码互挡定位；自动保存等常规后台成功态默认静默。
- 模块元数据统一在 `src/lib/module-metadata.ts` 声明 `domain`、`tool` 与 `platforms` 作为单一真相源，桌面可折叠分组侧栏、概览页、全局 `⌘K` 命令面板与平台守卫均从此推导；避免在多个文件中重复维护模块白名单。
- 性能与按需加载：`src/App.css` 仅静态 `@import` 默认核心字体（Geist / Geist Mono），可选中文字体仅通过 `@font-face` 按需触发，禁止全量静态引入未使用主题字体包；路由启用 `defaultPreload: "intent"`，重型能力与非首屏浮层（`MiniPlayer`、`SidebarMiniPlayer`、`TransferDock`、`CommandPalette`）保持懒加载；动效统一处理 `prefers-reduced-motion`。
- 外观单一真相源与多窗口同步：主窗口与辅助桌面 WebView（如划词翻译浮窗）统一经 `src/lib/initial-appearance.ts`（`restoreStoredAppearance` / `applyAppearanceSnapshot`）恢复与应用明暗模式、主题、中文字体和显示比例；辅助窗口须同时监听 Tauri 跨窗口外观事件（如 `listenSelectionAppearance`）、`storage` 与 `prefers-color-scheme`，不得假定隐藏或置顶 WebView 能收到 DOM `storage` 事件。
- 纯文本剪贴板读写统一复用 `src/lib/clipboard.ts`（`copyPlainText` / `CopyButton`），不在业务页面散落调用 `navigator.clipboard.writeText` 或 `writeText`；中文输入法回车/快捷键处理须守卫 `event.nativeEvent.isComposing || event.key === "Process"`。
- 原生媒体控制（`src-tauri/src/adapters/music/` 与 `plugins/native-music/`）：macOS 经 `MusicNowPlaying.m` 将所有 AppKit / `MPNowPlayingInfoCenter` / `MPRemoteCommandCenter` 调用派发到主队列，显式禁用 `skipBackwardCommand` / `skipForwardCommand` 以展示切歌按钮；非 macOS 桌面端使用 `souvlaki` 并处理 `Raise` 唤起主窗口；全端统一同步 `QueueCapabilities`（`canPrevious`、`canNext`、`queueIndex`、`queueCount`），桌面远端封面经 `artwork.rs` 解码并规范化为有界本地 JPEG 缓存。
- TS/TSX/Rust 文件最多 600 行；shadcn `components/ui/`、`bindings.ts`、`routeTree.gen.ts` 除外。
- 前端注释用中文，Rust 注释用英文；解释非直观逻辑、协议、并发和生命周期的原因。
- 业务归所属 feature/module，公共层只放共用能力；临时状态留页面，跨页资源按自身生命周期管理。
- 功能目录（`src/features/<feature>` 与 `src-tauri/src/modules/<module>`）体量较小时保持扁平；当顶层文件超过约 25 个且跨多个子域时，顶层只保留页面、契约入口与共享状态，其余按单层业务子域归类，避免平铺过载或无意义深层嵌套。
- 可缓存的后端读取由 TanStack Query 持有唯一响应，查询 key 包含完整资源身份；查询定义归 feature，Zustand 保留偏好、草稿和运行期准入。沿用共享客户端的离线可读、禁用自动重试与焦点/重连刷新默认值。
- 密码、token、配对码、临时访问 URL、原始文件字节和原生句柄不得进入 Query/Mutation 缓存。写操作、认证、流式任务和 worker 生命周期保持显式控制；取消查询只放弃旧结果，不视为原生任务已退出。写后失效覆盖源/目标资源，刷新错误不改变写入成功事实；分区清理和 reset 使用共享清理入口，迟到写回须核对数据分区与运行期代次。
- IPC 统一走 `src/lib/ipc.ts`，事件统一走 `src/lib/events.ts`；契约在 Rust 定义，由 Specta 自动生成前端类型。
- IPC 契约变更后运行 `pnpm bindings:generate`；开发类型包含所有平台命令，应用注册表按目标裁剪。
- Tauri 核心与官方插件的前端包和 Rust crate 保持相同主次版本；前端运行时包限定次版本，升级时同步检查 `pnpm-lock.yaml` 与 `Cargo.lock`，运行 `pnpm check:tauri`。
- 新功能沿用统一注册入口：前端接入路由、模块元数据和平台守卫；后端在 `app/registry` 登记命令与事件类型，同步 `command_baseline.txt`，由 `app/services` 装配。
- 错误统一为 `AppError { kind, code, message, args }`，全链路保留；按 kind/code 判断，前端用 `describeError` 展示。React 组件使用 `describeError(error, t)`，`t` 来自 `useLingui()`，确保 React Compiler 能追踪语言切换。业务错误用英文诊断，展示文案走 Lingui；新增面向用户的 `external` 错误码须同步在 `src/lib/errors/messages.ts` 登记本地化文案。
- 与外部交互的功能统一接入共享执行日志，覆盖 HTTP/AI、SSH、SFTP 及后续协议；口径是“与外部交互时能看到发送了什么参数、执行了什么命令、接收了什么数据、报了什么错”，**包含入站连接与对等连接**（LAN 服务端、游戏房间），不限于我们主动调用外部服务。由各协议在实际执行边界采集请求/操作、参数或命令、返回结果和原始错误，按操作身份关联现有操作摘要。不得以 IPC 入参、推测内容或诊断摘要冒充实际收发内容，也不得为新功能另建独立日志体系。判定能否接入看**协议边界是否由我们实现**：边界在我们手里（我们调 reqwest/ssh2、我们自己写的路由或 framing）可接入；边界在第三方库里且库未暴露注入点（如 librqbit）不可接入，此时应加强该模块自己的结构化状态展示而非塞进面板。
- 执行日志是**全局、统一文件存储、可丢弃**的活动视图：进程内只有一个作用域，桌面左侧导航与移动标题栏提供入口，进入独立活动页查看，不使用底部日志区；切页和返回不清空。日志写入当前 app 专属日志目录的 JSONL 文件，由单 writer 异步追加、按天和容量轮转，默认保留 7 天、总预算 100 MiB；页面以事件推送（`diagnostics://activity`）触发分页投影重读，兜底轮询仅在事件丢失时生效，游标和清理 generation 是权威信号。
- 操作摘要与执行详情统一在活动日志页展示，仅按明确的 `operationId` 关联，旧记录不得按时间或对象猜测合并。列表只读取摘要投影，详情通过 `logs_detail` 按 ID 重建；手动清空统一日志文件和当前内存投影，按文件范围清理，不影响运行任务；协议正文不得迁入业务数据库，用户可查看日志并打开日志目录。
- 执行日志仅对密钥、密码、token、私钥、认证头等凭据脱敏，其余已采集内容原样保留；原始错误详情与结构化 `AppError` 并存。凭据在进入日志缓冲前处理，覆盖请求、响应及错误中的回显；明确标注脱敏、截断和未采集内容，不伪造不可观察的协议数据。采集与缓冲必须有界，日志失败不得改变业务结果、触发重试或阻塞传输；通知监听者须在释放记录锁之后进行，不默认录制交互终端逐键输入或文件内容。
- 用户可见文案全部走 Lingui；提交 `messages.po`。文案改动后执行 `pnpm run i18n:extract && pnpm run i18n:compile && pnpm build`。
- 阻塞工作放后端 blocking 管道；异步处理竞态、取消和清理，任务完成以实际 worker 退出为准。
- 数据迁移须版本化、幂等并保留用户数据；reset 与任务互斥，保留有效迁移标志；SQL 参数化。
- 敏感凭据（`vault_entries.password`、`hosts.password`、`ssh_keys.private_key`）统一经 `storage/secrets.rs`（系统 Keyring/Keystore 托管 DEK + `ChaCha20-Poly1305`，`enc:v1:` 前缀）透明静态加密落库并平滑升级旧明文；SSH 握手后、认证前必须经 `KnownHostsRepository`（TOFU / `ssh_known_hosts`）校验主机密钥指纹；文件打开/保存对话框由 Rust 侧 `filesystem_pick_files` / `filesystem_save_file` 执行并仅对系统对话框真实返回路径授予会话级 `fs:scope`。
- 本地维护的 `components/ui` 同样纳入 ESLint/Prettier；不再按上游组件名整目录排除。
- 修改后运行相关构建、lint 和定向测试；前端单元测试与源码同目录，Rust 测试放独立文件；工程检查放 `tests/checks/`，构建和维护工具放 `scripts/`。
- 实现与测试完成后清理本项目在系统临时目录（如 `/private/tmp`、`/private/temp`）创建的模型下载、验证脚本、日志和临时构建/快照；先将必要验证结论写入方案文档，核对文件归属与占用并停止自己的临时进程，不误删并行任务仍在使用的文件。
- 前端测试文件中的 `describe`、`it`、`test` 标题统一使用中文。
- 前端函数体、类和类型声明、测试套件/用例/生命周期钩子之间统一空一行；连续 import、普通变量、表达式形式的箭头函数和同一函数的重载签名可紧凑排列。由 ESLint 检查/修复空行，Prettier 处理其余格式，执行 `pnpm lint:fix` 可补齐空行。
- 后续新增或发现需要长期遵守的规范、禁止行为，及时更新本文件，合并去重，保持简洁。

## 提交规范

- 改动必须在独立分支提交，禁止直接在主分支提交；开始提交前核对当前分支，若仍在主分支则先创建并切换到对应主题分支。
- 完成改动后不自动提交，须向用户呈现改动摘要并等待用户手动确认后再提交；用户未确认前不执行 commit。只提交不推送，推送需用户明确要求。
- 只提交已完成的改动；仍是半成品时只暂存（`git add`）不提交，待完整后再提交。
- 按主题拆分：一个提交只做一件事，多个主题拆成多个提交，不混入无关改动。
- 提交标题必须采用 `type: emoji 中文简述`，不使用 scope，支持 `!` 破坏性变更标记；类型为 `feat`、`fix`、`perf`、`refactor`、`docs`、`test`、`build`、`ci`、`style`、`chore`、`revert`。`commit-msg` 使用 commitlint 校验，缺少或不符合前缀规范时禁止提交。
- 每次提交必须使用 `commitlint.config.mjs` 中与 type 对应的 emoji，放在冒号后的描述开头（如 `feat: ✨ 新增功能`、`refactor: ♻️ 调整模块结构`），不替代类型前缀；可通过 `pnpm commit` 使用 cz-git 自动选择。
- 除非用户明确要求，提交信息不写测试通过、构建通过等验证结果。
- 提交和暂存只涉及本次改动涉及的文件，不覆盖或回退他人未提交的改动。

## 禁止行为

- 禁止用 npm/yarn，禁止手改生成物或在前端另写 IPC 契约；不手改 `src/types.ts`，不提交 `src/locales/**/messages.ts`。
- React Compiler 已启用，禁止常规手写 `useMemo` / `useCallback` / `memo`；特殊优化须说明依据。
- 禁止 Rust 生产路径使用 `.unwrap()`、`.expect()`、`panic!`，禁止日志或错误泄露密钥、口令、token。
- 禁止按错误文案判断类别、将结构化错误转成字符串传递，或把查询失败当作数据不存在。
- 禁止失败回滚误删已有资源、擅自删除用户文件，或以破坏性操作掩盖清理失败；破坏性测试使用隔离数据。
- 禁止自动重放认证或写操作；AI 服务密钥只能覆盖、不回显，不进入公开快照，关闭或切页清理密钥输入。
- 禁止覆盖或回退他人的未提交改动；提交和暂存只处理本次改动涉及的文件。
- 真机测试须先列计划并获用户确认；确认前禁止自行安装、启动或操作设备验收。
- 验收构建须隔离应用数据和凭据；普通自动化测试禁止访问真实系统凭据。
- 禁止把构建通过或浏览器模拟当作原生/真实后端验收；未测不得标记通过。
