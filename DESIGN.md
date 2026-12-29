# 页面设计规范

本文件是 MFTP 页面、布局和交互的长期约定；架构、平台边界与代码规则见 [AGENTS.md](AGENTS.md)。规则条目用 `不要：` 标注禁止做法。

> **Figma 设计稿**：[MFTP · 新版页面设计](https://www.figma.com/design/X942gubNPyiCdORV2roVR4?node-id=3-2)

## 视觉方向与核心原则

MFTP 采用**冷静克制的专业工程风（Linear / Raycast / Zed 气质）**与**弱化按钮与传统表单**的交互理念：工具退居内容之后，通过清晰的信息层级、克制的表面对比和低摩擦的直操作承载高频任务。

- **三层表面层级**：以 `--canvas`（底座与侧栏）→ `--surface`（主画布）→ `--elevated`（弹窗、命令面板、浮层）建立空间层次，配合 1px hairline 边框（`--border`）；遮罩统一使用 `bg-(--scrim)`。不要：卡片套卡片、用粗线与网格竖线切割界面，或在遮罩上硬编码 `bg-black/*`。
- **克制的主题与配色**：维护 5 套手工精调内置主题（`default` Graphite、`paper` 暖纸、`nordic` 峡湾、`contrast` 高对比、`aurora` 极光），明暗双模式遵循 WCAG AA。标准、磨砂玻璃、液态玻璃与配色独立。标准模式保留原有圆角和边框规范，液态圆角、折射和按压不改变布局或热区。
- **玻璃背景**由主窗口 `[data-material-shell]` 统一绘制。侧栏、应用内标题、`main` 和 `SplitWorkbench` 共用连续渐变。自定义分栏在原底色类旁加 `workbench-pane`，保留原有分隔线和布局。卡片、浮层、吸顶表头、终端与编辑器保留各自的表面。
- **统一轻边界**：同行控件（搜索框、速记条、下拉、分段）共享同一高度（`h-8` / `h-9`）、圆角（`rounded-lg`）、淡底色（`bg-muted/35`）与 1px 细描边（`border-border/80`），聚焦时点亮主色细边。
- **弱化按钮**：常规工具栏与行内次要动作默认用无边框 `ghost`，桌面列表行操作默认悬停/聚焦显现，且必须配合 `pointer-coarse:opacity-100`（浮层覆盖操作条同时加 `pointer-coarse:static pointer-coarse:pointer-events-auto`）；每个视图最多 1 个主 CTA，优先 `variant="soft"`（最终确认或强引导才用实心 `default`）。不要：在工具栏堆砌带边框或高饱和实心按钮。
- **紧凑内容优先**：能用单行速记（`CaptureLine`）、原位可编辑或实时双栏完成的场景优先直操作；列表优先用单一外框内的紧凑分割线行（`HairlineList`），标题前置，状态用微点或淡底色标签。不要：把列表项拆成厚重卡片、堆砌实心彩色徽章，或给单选项能力放假下拉框。
- **零死胡同与清晰状态**：错误、断连、空列表、缺少依赖必须就地提供恢复出口或主操作，不出现死锁流。

## 页面类型、导航与浮层

| 类型              | 典型内容                             | 实现入口                                                             |
| ----------------- | ------------------------------------ | -------------------------------------------------------------------- |
| 标准工作台/配置页 | 概览、设置、关于、密码本、开发工具   | `AppPageLayout` + `components/workbench/` 原语                       |
| 列表与分栏工作区  | 待办事项、音乐、Agent 会话、活动日志 | `AppPageLayout` / `SplitWorkbench`（或 `ToolPageHeader` + 独立分栏） |
| 沉浸式页          | SSH 终端、SFTP 文件、棋盘、媒体预览  | `ToolPageHeader`，业务区域拥有独立布局                               |

- **单一心智域真相源**：模块 `domain`（`connect`/`dev`/`personal`/`leisure`）、平台能力与恢复路由统一声明于 `src/lib/module-metadata.ts`，桌面侧栏、概览页、命令面板与平台守卫均从此推导。
- **桌面端壳体**：默认窗口 `1120×740`（最小 `760×520`），原生桌面窗口控制与 `ToolPageHeader` 共用 44px 首行和主窗口背景，保留 `data-tauri-drag-region` 拖动与双击行为；macOS 保留原生紧凑红绿灯并将折叠入口放在其右邻，Windows/Linux 窗口控制固定在右侧、折叠入口在左侧。左侧可折叠分组侧栏（`208px`/`56px`，持久化至 `settings`；原生 macOS 小比例下仍保留按钮安全宽度），含 `⌘K` 命令面板入口，底部常驻活动与设置入口（收起的 `MiniPlayer` 化为 `SidebarMiniPlayer`）；侧栏可见时隐藏默认“返回首页”箭头，仅保留显式子页返回（`leading`）。浏览器和移动端保留各自外壳与响应式规则。
- **移动端底部导航**：按一级分类与设置组织，采用贴底全宽磨砂底栏（`bg-sidebar/95 backdrop-blur-md border-t border-sidebar-border`、单项 `min-h-12` 随显示大小等比缩放、纯图标居中搭配激活项柔和胶囊 `bg-accent-soft text-primary`、`aria-current="page"` 与 `sr-only` 读屏名称），通过 `ResizeObserver` 向 `useDockOffsetStore` 上报高度；子页隐藏底栏并保留原返回上下文。不要：在底栏堆叠图标下方文字，或混淆返回上一级与回首页。
- **全局命令面板（`⌘K` / `Ctrl+K`）**：覆盖模块跳转、SSH 主机直连、设置子页与外观/侧栏快捷切换，全键盘操作。
- **浮层协调**：`BottomNavigationMobile`、`MiniPlayer`、`TransferDock`、`Toaster` 统一经 `src/store/dock-offset.ts`（`useDockOffsetStore`）协同避让；桌面 `TransferDock` 与 `Toaster` 共用 `FLOATING_DOCK_WIDTH`（`22rem`）与 `FLOATING_DOCK_EDGE_PX`（`16px`）；`TransferDock` 在 `/activity` 自动隐藏。不要：硬编码 `bottom` 导致浮层互挡。
- **移动端原生返回与键盘**：主导航切换不累积返回历史；iOS 返回手势与离开守卫同步 `useNativeBackGuard`，返回父级复用 `BackLink`；软键盘显隐依据原生通道状态切换底栏。不要：以全屏触摸监听模拟返回，或用输入框焦点代替原生键盘状态。

## 页面骨架与滚动安全区

- **标题栏**：统一复用 `ToolPageHeader`（桌面 `min-h-11`，窄屏/粗指针最低 52px，全页唯一 `<h1>`），保持单行 `[返回] · [标题与副说明] · [最多 1 主动作 + 次要动作]`；搜索筛选放内容区，自动保存等常规后台成功态默认静默。小游戏标题栏、状态与辅助弹窗统一复用 `src/features/games/engine/ui/` 原语。
- **内容容器与滚动**：优先使用 `AppPageLayout`（限宽 `app-page-width` 72rem，画布显式 `width="full"`），间距由 `contentDensity` 控制，不要用 `contentClassName` 覆盖 `gap-*`；显式声明 `scroll="page"` 或 `scroll="content"`，每屏只设一个主要滚动容器，不在可滚动页内嵌固定高度滚动盒（虚拟列表除外）；`bottomInset="scroll"` 的内部滚动容器须带 `app-scroll-safe-end`。
- **触底加载与画布手势**：分页续载复用 `ScrollLoadTrigger`；沉浸式画布合理区分手势归属，不让 `touch-action: none` 吞掉页面滚动。

## 表面、间距、字体与图标

- **间距节奏**：页面边距 `app-page-gutter`（`0.75rem` / md `1rem`），主区域 `gap-4`（紧凑 `gap-3`），同组控件 `gap-2`，通过 `flex/grid + gap` 控制，不靠相邻 margin 拼凑。面板圆角统一 `rounded-xl`。
- **字体与输入下限**：静态仅加载 Geist / Geist Mono 与系统中文栈，其余中文字体按需触发并联动 `--font-cjk-token` 与 `--font-poetry-token`；数字与进度统一 `tabular-nums`。字段说明用 `FieldDescription`，其他说明用 `app-description`。移动端文本输入保持 `>= 16px` 防 iOS 缩放（常规 `text-base md:text-sm`，紧凑 `text-base md:text-xs`，自定义 `<textarea>` 须带 `data-slot="textarea"` 承接 `App.css` 兜底）。不要：在移动端输入框写裸 `text-xs` / `text-sm`。
- **语义色与图标**：状态色统一用 `primary`/`muted-foreground`/`destructive`/`success`/`warning` 及其柔和底色，深色与高对比度主题均需保证对比度；不硬编码 `text-white` / `bg-white`。跨模块同语义用同一图标（更多 `Ellipsis`、筛选 `ListFilter`），图标按钮必须有可访问名称。

## 控件、表单、弹窗与状态

- **直操作与表单**：速记用 `CaptureLine`，行内轻编辑用 `Input/Textarea variant="quiet"`，开关用 `Switch`，2–5 项固定模式用 `FixedToggleGroup`，多维筛选用 `Select`。完整表单用 `FieldGroup`/`Field`/`FieldLabel`/`FieldDescription`/`FieldError`，错误只用 `FieldError`（`role="alert"`）并配对 `id` + `aria-describedby`；凭据输入非受控、不回显、卸载擦除。
- **弹窗与抽屉**：短确认用 `AlertDialog`，复杂编辑用 `DialogLayoutContent`，队列/详情/预览优先 `Sheet`（桌面默认侧滑，移动端默认转为带顶置抓手与下拉关闭的底部抽屉，且按贴边方向精确分配安全区——底部抽屉不叠加 `--safe-top`）。`SheetHeader` 与 `DialogLayoutHeader` 优先启用 `showCloseButton`（并配合 `actions` 插槽）同排居中对齐，禁止靠 `pr-7` 硬留白与绝对定位关闭键拼凑。`DialogContent`、`AlertDialogContent`、`DialogLayoutContent`、`SheetContent`、`PopoverContent`、`SelectContent`、`DropdownMenuContent`、`ContextMenuContent` 与 `AppPageLayout` 默认启用 `adaptiveDensity = true`；`SheetContent` 的安全区留白固定追加在 `className` 之后；桌面弹窗宽度必须带 `md:` 前缀（如 `md:max-w-lg`）。
- **危险确认与取消**：删除、清空、覆盖、停止任务等破坏性确认按钮强制 `variant="destructive"`，取消按钮统一 `variant="outline"`。
- **六态完整与错误分层**：整区加载（`role="status"`）、空态与失败（`role="alert"`）统一用 `StateView`；局部失败与告警统一用 `InlineErrorBanner`（支持 `tone="error" | "warning"` 与重试动作），与 `FieldError` 及 `toast` 各司其职。空态区分“暂无数据”（提供主创建 CTA）与“筛选无结果”（提供“清除筛选”）。
- **行操作双端对等**：移动端 ≤3 项用下拉菜单，4–6 项用底部弹层（`ActionListSheetContent` + `density="row"`）。

## 响应式、触控与动效

- 布局切换以 `md`（48rem）与 `useDesktopLayout` 为准，平台能力通过 `src/lib/platform.ts` 判断。不要：用窗口宽度推断操作系统。
- 窄屏与粗指针下使用**纯 rem 实体触控高度刻度**（默认 100% 比例下常规控件 `2.75rem`/44px、紧凑工具栏 `2.5rem`/40px、行内微操作 `2.25rem`/36px 并以无布局占位伪元素补足触控缓冲；随用户调整显示大小 75%/125% 等比缩放，不写死 px 下限；桌面精细指针完全保持原紧凑高度不受影响），由 `Button` 默认 `density="auto"` 与 `ui-density-adaptive` 自动承接；仅 `tests/checks/ui-guardrails.test.mjs` 显式放行的非标准容器允许 `density="default"`。不要：内联 `minHeight`/`minWidth`、往默认自带作用域的弹窗/弹层重复叠加 `ui-density-adaptive`，或把触控控件塞进写死 `h-10`/`h-11` 的移动端容器。
- **移动端控件精简策略（桌面端保持现状）**：窄屏（`< md`）工具栏、底栏与操作条不混排「纯图标」与「图标 + 文字」——图标与动作强绑定的场景优先纯图标（配完整 `aria-label` / `sr-only`），抽象语义、多态分段器与确认类按钮用纯文字，仅纵向抽屉行（`density="row"`）、空态/表单整宽主 CTA、选择器与动态状态胶囊保留图文；移动端媒体与游戏音量交由系统实体按键控制，不单独显示应用内音量滑块或按钮。
- 软键盘（`data-ime-visible="true"`）可见时同步隐藏底部导航与 `MiniPlayer`；编辑态弹窗与终端挂载禁止无条件 `autoFocus` 强弹软键盘；关键移动端状态确认可复用 `src/lib/haptics.ts`（桌面端恒为空操作并尊重 `prefers-reduced-motion`）。
- 悬停显现操作同步提供 `group-focus-within` 与 `pointer-coarse` 兜底；纯触控设备（`(hover: none)`）由 `Tooltip` 自动静默；桌面窄浮窗（如 360px 划词窗）须重置 `--ui-icon-size*` 避免误命中移动端放大规则。
- 动效服务于状态与空间变化（150–250ms），统一遵循 `src/App.css` 曲线 Token 与 `src/lib/motion.ts` / `src/components/motion/` 原语：移动端及窄屏二次确认框（`AlertDialog`）固定居中淡入淡出，不随点击位置移动。其他正面弹窗默认经触发源追踪（`src/lib/trigger-origin.ts`）克制自然地从点击按钮方向展开/收回，高频键盘入口（如 `⌘K` 命令面板）保持居中极速；移动端底部弹层走抽屉滑轨；悬停微位移限定 `@media (hover: hover) and (pointer: fine)`；所有旋转、脉冲和过渡动画必须处理 `prefers-reduced-motion`（`motion-safe:` / `motion-reduce:`、`MotionProvider`、`prefersReducedMotion()`）。折叠箭头统一“收起朝右、展开朝下”并配对 `aria-expanded`；虚拟列表响应 `useVirtualizerFontSize`。

## 交付前自检

- [ ] 无卡片套卡片、单选项假下拉、多余外框按钮或可滚动页内嵌固定高度滚动盒
- [ ] 全页唯一 `<h1>`（`ToolPageHeader`），表单 / 局部 / 整区错误分别使用 `FieldError` / `InlineErrorBanner` / `StateView` 且均带 `role="alert"`
- [ ] 桌面弹窗宽度带 `md:` 前缀，危险确认按钮用 `variant="destructive"`，取消按钮用 `variant="outline"`
- [ ] 空态有主 CTA，筛选无结果有“清除筛选”，错误/断连/缺依赖有就地恢复出口
- [ ] 动效与过渡均处理 `prefers-reduced-motion`
- [ ] 双端操作对等（悬停行操作带 `pointer-coarse` 兜底），移动端输入框 `>= 16px`，浮层互不遮挡，触控热区未被手写样式压过
- [ ] 中英文文案走 Lingui 且无缺失，明暗与 5 套内置主题均清晰可读，材质切换保持原有间距，切回标准恢复各控件样式

## 参考入口

- 工作台与动效原语：`src/components/workbench/`、`src/components/motion/`、`src/lib/motion.ts`、`src/lib/trigger-origin.ts`
- 页面骨架与标题栏：`src/components/AppPageLayout.tsx`、`src/components/ToolPageHeader.tsx`
- 模块真相源与命令面板：`src/lib/module-metadata.ts`、`src/features/command-palette/CommandPalette.tsx`
- 壳体与浮层协调：`src/features/navigation/NavigationRail.desktop.tsx`、`src/features/navigation/BottomNavigation.mobile.tsx`、`src/store/dock-offset.ts`
- 主题与外观同步：`src/App.css`、`src/themes/presets.css`、`src/lib/color-theme.ts`、`src/lib/initial-appearance.ts`
- 速记条与主从工作台：`src/features/todo/TodoTool.tsx`
- 表单校验：`src/features/todo/TodoItemDialog.tsx`
- 行操作双端参照：`src/features/ssh-sftp/components/sftp/SftpRow.tsx`
