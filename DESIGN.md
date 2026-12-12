# 页面设计规范

本文件是 MFTP 页面、布局和交互的共同约定。新增功能、调整界面和审查 UI 前必须阅读；架构、平台边界和代码规则见 [AGENTS.md](AGENTS.md)。

## 视觉方向与核心原则

MFTP 采用**冷静克制的专业工程风（Linear / Raycast / Zed 气质）**与**弱化按钮与传统表单**的交互理念：工具退居内容之后，通过清晰的信息层级、克制的表面对比和低摩擦的直操作承载高频任务。

- **三层表面层级**：以 `--canvas`（窗口底座与侧栏）→ `--surface`（主画布）→ `--elevated`（弹窗、命令面板、浮层）建立空间层次，配合极细 1px hairline 边框（`--border`）区分边界；弹窗与抽屉遮罩统一使用 `--scrim` 令牌（`bg-(--scrim)`）。不要：在页面中层层嵌套带边框卡片（卡片套卡片），用粗黑线与 Excel 网格竖线切割界面，或在遮罩上硬编码 `bg-black/10` 等固定透明度。
- **克制的主题与配色**：仅维护 4 套手工精调内置主题（`default` Graphite 石墨靛蓝、`paper` 暖纸、`nordic` 峡湾、`contrast` 高对比），明暗双模式均须满足 WCAG AA 对比度并保持固定圆角刻度。不要：引入未经校色的外部社区主题或允许主题篡改控件圆角比例。
- **克制、紧凑与统一轻边界**：便捷优先、交互自然、视觉统一。“弱化按钮与传统表单”不等于随意删光边框导致控件失焦或与相邻下拉割裂；正确做法是让同行控件（搜索框、速记条、下拉、分段）共享**同一高度（`h-8` / `h-9`）、同一圆角（`rounded-lg`）、同一极淡底色（`bg-muted/35`）与统一 1px 细描边（`border-border/80`）**，仅在聚焦时点亮主色细边。
- **弱化按钮**：常规工具栏与行内次要动作默认使用无边框 `ghost`，桌面列表行操作默认悬停/聚焦显现（`md:opacity-0 md:group-hover/*:opacity-100 md:group-focus-within/*:opacity-100`），且必须配合 `pointer-coarse:opacity-100`（浮层覆盖操作条同时加 `pointer-coarse:static pointer-coarse:pointer-events-auto`）确保宽屏触控设备可直接操作；每个视图最多保留 **1 个** 主 CTA，且优先使用柔和强调 `variant="soft"`（仅在最终确认或极端强引导时使用实心 `default`）。不要：在工具栏堆砌一排带边框或高饱和实心按钮。
- **紧凑内容优先**：能用单行速记（`CaptureLine`）、原位可编辑或实时双栏转换完成的场景，优先直操作；列表优先用单一外框内的紧凑分割线行（`border-b`）承载，标题前置，优先级/分类使用柔和微点与淡底色标签而非高饱和实心徽章。不要：把所有列表项拆成厚重卡片并堆砌多层彩色徽章，或给单选项能力放置假下拉框。
- **零死胡同与清晰状态**：错误、断连、空列表、缺少依赖（如无 SSH 密钥、无翻译模型）必须就地给出明确恢复出口或主操作；不出现无法退出的死锁流。
- 规则条目用 `例外：` 标注允许的偏离，用 `不要：` 标注明确禁止的做法。本文件只保存长期规则，任务方案与进度放独立文档。

## 页面类型与导航

| 类型              | 典型内容                             | 实现入口                                                                                                 |
| ----------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 标准工作台/配置页 | 概览、设置、关于、密码本、开发工具   | `AppPageLayout` + `components/workbench/` 原语                                                           |
| 列表与分栏工作区  | 待办事项、音乐、Agent 会话、活动日志 | `AppPageLayout` / `SplitWorkbench`（或 `ToolPageHeader` + 独立分栏），显式选择宽度、内容密度与滚动所有权 |
| 沉浸式页          | SSH 终端、SFTP 文件、棋盘、媒体预览  | `ToolPageHeader`，业务区域拥有自己的布局                                                                 |

- **单一心智域真相源**：所有模块在 `src/lib/module-metadata.ts` 声明所属 `domain`（`connect` 连接与传输 / `dev` 开发与工具 / `personal` 个人空间 / `leisure` 内容与休闲）、平台能力与恢复路由。桌面分组侧栏、概览页、命令面板与平台守卫均从此清单推导。不要：在多个文件各自手写模块分组或白名单。
- **桌面端工作台壳体**：默认窗口 `1120×740`（最小 `760×520`），全桌面端统一使用系统原生标题栏（并在侧栏顶区与 `ToolPageHeader` 保留 `data-tauri-drag-region`）；左侧为可折叠分组侧栏（`208px` / `56px`，即 `w-52` / `w-14`，持久化至 `settings`），顶部折叠栏与右侧 `ToolPageHeader` 等高（`h-11`）且折叠按钮坐标不动；其下常驻 `⌘K` / `Ctrl+K` 命令面板入口，底部常驻统一活动入口与设置（桌面端收起的 `MiniPlayer` 以 `SidebarMiniPlayer` 微胶囊收纳于底栏上方，折叠/展开共享同一封面实例）。桌面侧栏可见时默认隐藏 `ToolPageHeader` 的冗余“返回首页”箭头，仅保留显式子页返回（`leading`）。
- **移动端底部导航**：按一级分类与设置组织（工具 / 文库 / 音乐 / 可选小游戏 / 设置），采用贴底全宽磨砂底栏（`bg-sidebar/95 backdrop-blur-md border-t border-sidebar-border`，`pb-[max(0.25rem,var(--safe-bottom,0px))]`，内层 `max-w-lg` 居中，单项 `min-h-[max(48px,3rem)]`）；激活项使用柔和图标胶囊（`bg-accent-soft text-primary`、`h-7 w-11 rounded-full`、`strokeWidth` `2.15` vs `1.75`）与 `aria-current="page"`，图标标 `aria-hidden`，悬停着色限定在 `[@media(hover:hover)]`；挂载时通过 `ResizeObserver` 向 `useDockOffsetStore.setBottomNavHeight` 上报实际高度并在卸载时清零。子页隐藏底栏，文库详情、音乐播放器与设置内页保留原返回上下文。不要：把返回上一级和回首页混为一谈。
- **全局命令面板（`⌘K` / `Ctrl+K`）**：覆盖全站模块跳转、SSH 主机直连、设置子页直达与快捷外观/侧栏切换，支持全键盘方向键与回车操作。
- **浮层协调**：底部导航与浮层（`BottomNavigationMobile`、`MiniPlayer`、`TransferDock`、`Toaster`）统一通过 `useDockOffsetStore`（`bottomNavHeight` / `miniPlayerHeight` / `offset`）协同避让；桌面端 `TransferDock` 与 `Toaster` 共用 `FLOATING_DOCK_WIDTH`（`22rem`）与 `FLOATING_DOCK_EDGE_PX`（`16px`）严格对齐堆叠。`MiniPlayer` 在桌面端支持收起到侧栏（`SidebarMiniPlayer`），播放队列在 `/music` 且 `>= 64rem`（`lg`）时切换右侧停靠 `QueuePanel`，其余桌面场景通过 `QueueSheet` 就地展开；移动端 `MiniPlayer` 仅保留播放/暂停与下一首（点曲目直达 `/music/player`）。`TransferDock` 在 `/activity` 页面自动隐藏。不要：用硬编码 `bottom` 让多个浮层互相遮挡。
- **移动端原生返回与键盘**：移动主导航切换不累积 Tab 返回历史；iOS 返回手势与业务离开守卫同步 `useNativeBackGuard`，返回父级链接复用 `BackLink`；软键盘显隐依据原生通道状态隐藏/恢复底栏（Android 与 iOS 行为一致）。不要：用全屏触摸监听模拟滑动跳页，或以输入框焦点代替原生键盘状态。

## 页面骨架

页面由标题栏、内容容器、滚动和安全区四部分组成；滚动所有权在打开页面时显式选定。

### 标题栏

- 所有页面标题栏共用 `ToolPageHeader`：桌面高度 44px（`min-h-11`），窄屏/粗指针最低 48px，左右边距 `0.75rem`（md 起 `1rem`）；标题 `text-sm font-semibold`，全页仅保留此一处 `<h1>`。不要：在正文内重复渲染第二个 `<h1>`，或另加内边距撑高标题栏。
- 标题栏保持单行，按 `[返回] · [标题与副说明] · [最多 1 个主动作 + 次要动作]` 排列；拥挤时低频动作收进已有菜单，搜索筛选放内容区。不要：把整条业务工具栏塞进标题栏。
- 业务内联提示放标题栏下方或对应区域内；自动保存等常规后台操作默认静默，不常驻成功提示或预留空白行。
- 小游戏标题栏统一复用 `BoardGameHeader`，对局状态复用 `GameMatchDisplay`，电脑思考复用 `GameThinkingIndicator`，短暂反馈走 `LightNotice`，正常存档恢复走 `GameRestoreDialog`；规则与信息按需通过 `GameHelpDialog` / `GameInfoPopover` 查看，不常驻占据舞台。

### 内容容器与滚动安全区

- 优先使用 `AppPageLayout`（自定义返回上下文时用 `ToolPageHeader` + `AppPageContent`），标准限宽 `app-page-width`（72rem），画布工作区显式 `width="full"`；间距由 `contentDensity` 控制，不要在调用方用 `contentClassName` 覆盖 `gap-*`。
- 显式声明 `scroll="page"` 或 `scroll="content"`，每屏只设一个主要滚动容器；禁止在可滚动页面内再嵌固定高度的二次滚动盒（虚拟列表除外）。
- `bottomInset="scroll"` 的内部滚动容器必须带 `app-scroll-safe-end`；应用外壳只负责裁剪与安全区定位，不承担滚动。
- 沉浸式画布（如棋盘/魔方）合理区分手势归属，不让 `touch-action: none` 吞掉可滚动页面手势。
- 连续浏览的分页列表复用共享 `ScrollLoadTrigger` 触底续载；忙碌、末页或失败时停止自动加载，失败显式重试。

## 表面、间距、字体与图标

- **表面与列表原语**：统一复用 `src/components/workbench/`（`SurfacePanel`、`HairlineList`、`PropertyRow`、`CaptureLine`、`SplitWorkbench`、`StateView`、`InlineErrorBanner`）。面板圆角统一 `rounded-xl`，内部控件遵循组件变体。
- **间距节奏**：页面边距 `app-page-gutter`（`0.75rem` / md `1rem`），主区域 `gap-4`（紧凑工作区 `gap-3`），同组控件 `gap-2`，通过 `flex/grid + gap` 控制节奏。不要：靠多个相邻 margin 拼凑间距。
- **字体与层级**：默认仅静态加载核心英文字体（Geist / Geist Mono）与系统中文栈，其余中文字体按需触发并同时联动 `--font-cjk-token` 与 `--font-poetry-token`；数字列、计数与进度统一使用 `tabular-nums`。
- **辅助说明与输入下限**：字段说明用 `FieldDescription`，其他说明统一用 `app-description`（`text-xs leading-normal text-muted-foreground`）；文本输入在移动端必须保持 `>= 16px` 防 iOS 聚焦缩放——常规输入（`Input` / `Textarea` / `CaptureLine`）用 `text-base md:text-sm`，紧凑搜索/筛选输入用 `text-base md:text-xs`，并由 `App.css` `@supports (-webkit-touch-callout: none)` 兜底 `max(16px, 1rem)`。不要：逐页覆盖说明字号、在移动端输入框写裸 `text-xs` / `text-sm`，或用说明样式展示校验错误。
- **语义色与图标**：状态统一使用 `primary`、`muted-foreground`、`destructive`、`success`、`warning` 及其柔和底色令牌；阵营/图表色在深色模式与高对比度预设下同步保证对比度，不硬编码 `text-white` / `bg-white`（含 `Slider` 滑块拇指用 `bg-background`、轨道用 `bg-muted`、模态遮罩用 `bg-(--scrim)`）。同一语义跨模块保持同一图标（如更多统一 `Ellipsis`、筛选统一 `ListFilter`），图标按钮必须有可访问名称。

## 控件、表单、弹窗与状态

- **直操作优先**：快速录入用 `CaptureLine`，行内可编辑值用 `Input variant="quiet"` / `Textarea variant="quiet"`，二值开关用 `Switch`，2–5 项需要直接切换/比较且放得下的固定模式用分段选择（`FixedToggleGroup`），多维筛选与动态列表用 `Select`。不要：为只有 1 个选项的能力放不可改的假下拉框。
- **表单与校验**：完整编辑表单使用 `FieldGroup` / `Field` / `FieldLabel` / `FieldDescription` / `FieldError`；校验错误必须用 `FieldError`（`role="alert"`）并配对稳定 `id` 与 `aria-describedby`。凭据输入保持非受控、不回显、卸载擦除。
- **弹窗与抽屉**：短确认用 `AlertDialog`；复杂编辑用 `DialogLayoutContent`（固定头尾、主体滚动）；列表队列、详情检视与预览优先右侧滑出 `Sheet`（移动端转为底部抽屉）。`DialogContent`、`AlertDialogContent`、`DialogLayoutContent`、`SheetContent` 与 `AppPageLayout` 默认启用 `adaptiveDensity = true`，遮罩统一使用 `bg-(--scrim)`；`SheetContent` 在 `className` 之后追加四向安全区留白，避免调用方 `p-0` / `py-0` 抹掉移动端安全区。设置桌面弹窗宽度必须带 `md:` 前缀（如 `md:max-w-lg`），避免被默认的 `md:max-w-sm` 覆盖。
- **危险确认与取消按钮**：删除、清空、覆盖、停止任务等破坏性操作必须二次确认、说明后果，确认按钮强制使用 `variant="destructive"`；弹窗取消按钮统一 `variant="outline"`。
- **六态完整与错误分层**：整区加载（`role="status"`）、空态与失败（`role="alert"`）统一复用 `StateView`；面板内或列表行的局部操作失败统一复用 `InlineErrorBanner`（`role="alert"`，支持附带重试操作），与表单字段错误（`FieldError`）及全局瞬态提示（`toast`）各司其职。空态区分“暂无数据”（提供主创建 CTA）与“筛选无结果”（必须提供“清除筛选”按钮）；禁用态须有可理解上下文。
- **行操作双端对等**：桌面端与移动端同一条目的操作能力保持一致；移动端 ≤3 项用下拉菜单，4–6 项用底部弹层（`ActionListSheetContent` + `density="row"` 整行高亮）。

## 响应式、触控与动效

- 布局切换统一以 `md`（48rem）与 `useDesktopLayout` 为准，平台能力通过平台 API 判断。不要：用窗口宽度推断操作系统。
- 窄屏与粗指针下触控热区不低于 `max(44px, 2.75rem)`，由 `Button` 默认 `density="auto"` 与容器 `ui-density-adaptive` 自动承接紧凑可见表面与扩展点击区；`density="default"` 仅允许用于由静态检查（`tests/checks/ui-guardrails.test.mjs`）显式放行的非标准容器（日历格、固定窄宽桌面浮窗、内容撑高控件）。不要：逐页手写 `density="adaptive"`、内联 `minHeight/minWidth` 或重复往默认自带作用域的弹窗叠加 `ui-density-adaptive`。
- **指针能力与桌面窄浮窗**：悬停显现的行操作须同步提供键盘聚焦（`group-focus-within`）与粗指针常显（`pointer-coarse:opacity-100`，浮层操作条加 `pointer-coarse:static pointer-coarse:pointer-events-auto`）；纯触控设备（`(hover: none)`）由 `Tooltip` 自动静默；固定窄宽的桌面独立浮窗（如 360px 划词翻译窗口）须经 `initial-appearance.ts` 与跨窗口事件同步外观，并在独立样式中重置 `--ui-icon-size*`，避免误命中 `< md` 的移动端放大规则。
- 动效服务于状态与空间变化（150–250ms），不延迟高频输入；所有旋转、脉冲和过渡动画必须尊重 `prefers-reduced-motion`（如 `motion-safe:animate-spin`、`motion-reduce:transition-none`、`motion-reduce:animate-none`）。
- 折叠箭头统一“收起朝右、展开朝下”并配对 `aria-expanded`；虚拟列表响应显示大小变化（`useVirtualizerFontSize`）。

## 交付前自检

- [ ] 页面未出现卡片套卡片、单选项假下拉、多余外框按钮或可滚动页内嵌固定高度滚动盒
- [ ] 全页仅有一个 `<h1>`（来自 `ToolPageHeader`），表单 / 局部 / 整区错误分别使用 `FieldError` / `InlineErrorBanner` / `StateView` 且均带 `role="alert"`
- [ ] 桌面弹窗宽度均带 `md:` 前缀，危险确认按钮使用 `variant="destructive"`，取消按钮使用 `variant="outline"`
- [ ] 空态提供主 CTA，筛选无结果提供“清除筛选”按钮；错误/断连/缺少依赖提供就地恢复出口
- [ ] 所有旋转与过渡动画均处理 `prefers-reduced-motion`
- [ ] 移动端与桌面端操作能力对等（悬停行操作带 `pointer-coarse` 兜底），输入框移动端 `>= 16px`（`text-base md:text-xs/sm`），浮层互不遮挡，触控下限未被手写样式压过
- [ ] 中英文文案走 Lingui 且无缺失，浅色/深色与 4 套内置主题均清晰可读

## 参考入口

- 工作台原语：`src/components/workbench/`（`SurfacePanel`、`HairlineList`、`PropertyRow`、`CaptureLine`、`SplitWorkbench`、`StateView`、`InlineErrorBanner`）
- 页面骨架与标题栏：`src/components/AppPageLayout.tsx`、`src/components/ToolPageHeader.tsx`
- 模块单一真相源与命令面板：`src/lib/module-metadata.ts`、`src/features/command-palette/CommandPalette.tsx`
- 壳体与浮层协调：`src/features/navigation/NavigationRail.desktop.tsx`、`src/features/navigation/BottomNavigation.mobile.tsx`、`src/features/transfers/dock-offset.ts`
- 主题与外观同步：`src/App.css`、`src/themes/presets.css`、`src/lib/color-theme.ts`、`src/lib/initial-appearance.ts`
- 速记条与主从工作台参照：`src/features/todo/TodoTool.tsx`
- 表单校验参照：`src/features/todo/TodoItemDialog.tsx`
- 行操作双端参照：`src/features/ssh-sftp/components/sftp/SftpRow.tsx`
