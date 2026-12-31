# 界面与组件设计规范

本文件是 MFTP 组件、页面、布局和交互的长期约定，适用于现有组件改造与后续新增组件；架构、平台边界与代码规则见 [AGENTS.md](AGENTS.md)。规则条目用 `不要：` 标注禁止做法。

> **Figma 设计稿**：[MFTP · 新版页面设计](https://www.figma.com/design/X942gubNPyiCdORV2roVR4?node-id=3-2)

## 视觉方向与核心原则

MFTP 采用**冷静克制的专业工程风（Linear / Raycast / Zed 气质）**与**弱化按钮与传统表单**的交互理念：工具退居内容之后，通过清晰的信息层级、克制的表面对比和低摩擦的直操作承载高频任务。

- **三层表面层级**：以 `--canvas`（底座与侧栏）→ `--surface`（主画布）→ `--elevated`（弹窗、命令面板、浮层）建立空间层次，配合 1px hairline 边框（`--border`）；遮罩统一使用 `bg-(--scrim)`。不要：卡片套卡片、用粗线与网格竖线切割界面，或在遮罩上硬编码 `bg-black/*`。
- **克制的主题与配色**：维护 5 套手工精调内置主题（`default` Graphite、`paper` 暖纸、`nordic` 峡湾、`contrast` 高对比、`aurora` 极光），明暗双模式遵循 WCAG AA。标准、磨砂玻璃、液态玻璃与配色独立。标准模式保留原有圆角和边框规范；液态玻璃使用下文专节约定的控件密度与材质，其余页面布局、对齐与触控安全规则沿用本文件。
- **玻璃背景**由主窗口 `[data-material-shell]` 统一绘制。侧栏、应用内标题、`main` 和 `SplitWorkbench` 共用连续渐变。自定义分栏在原底色类旁加 `workbench-pane`，保留原有分隔线和布局。卡片、浮层、吸顶表头、终端与编辑器保留各自的表面。
- **统一轻边界**：同行控件（搜索框、速记条、下拉、分段）共享同一高度（`h-8` / `h-9`）、圆角（`rounded-lg`）、淡底色（`bg-muted/35`）与 1px 细描边（`border-border/80`），聚焦时点亮主色细边；液态玻璃使用专节中的共享胶囊控件与尺寸 Token。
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
- **桌面端壳体**：默认窗口 `1120×740`（最小 `880×560`，宽度高于桌面布局断点 `48rem`），原生桌面窗口控制保留 44px 首行安全区，与右侧工作区共用连续背景；必要导航与控件可融入首行，不为模块标题另设一层头部。保留 `data-tauri-drag-region` 拖动与双击行为，交互控件与窗口控制互不遮挡；macOS 保留原生紧凑红绿灯，Windows/Linux 窗口控制固定在右侧。主侧栏与设置分类侧栏点击右侧分割线折叠/展开，也可向左拉动收起、向右拉动展开；拖动只切换状态，不连续调整宽度，不另放折叠图标；细线保留宽点击范围和键盘焦点。左侧可折叠分组侧栏（`208px`/`56px`，持久化至 `settings`；原生 macOS 小比例下仍保留窗口控制安全宽度），含 `⌘K` 命令面板入口，底部常驻活动与设置入口（收起的 `MiniPlayer` 化为 `SidebarMiniPlayer`）；侧栏可见时隐藏默认“返回首页”箭头，仅保留显式子页返回（`leading`）。浏览器和移动端保留各自外壳与响应式规则。
- **移动端底部导航**：按一级分类与设置组织，采用贴底全宽磨砂底栏（`bg-sidebar/95 backdrop-blur-md border-t border-sidebar-border`、单项 `min-h-12` 随显示大小等比缩放、纯图标居中搭配激活项柔和胶囊 `bg-accent-soft text-primary`、`aria-current="page"` 与 `sr-only` 读屏名称），通过 `ResizeObserver` 向 `useDockOffsetStore` 上报高度；子页隐藏底栏并保留原返回上下文。不要：在底栏堆叠图标下方文字，或混淆返回上一级与回首页。
- **全局命令面板（`⌘K` / `Ctrl+K`）**：覆盖模块跳转、SSH 主机直连、设置子页与外观/侧栏快捷切换，全键盘操作。
- **浮层协调**：`BottomNavigationMobile`、`MiniPlayer`、`TransferDock`、`Toaster` 统一经 `src/store/dock-offset.ts`（`useDockOffsetStore`）协同避让；桌面 `TransferDock` 与 `Toaster` 共用 `FLOATING_DOCK_WIDTH`（`22rem`）与 `FLOATING_DOCK_EDGE_PX`（`16px`）；`TransferDock` 在 `/activity` 自动隐藏。不要：硬编码 `bottom` 导致浮层互挡。
- **移动端原生返回与键盘**：主导航切换不累积返回历史；iOS 返回手势与离开守卫同步 `useNativeBackGuard`，返回父级复用 `BackLink`；软键盘显隐依据原生通道状态切换底栏。不要：以全屏触摸监听模拟返回，或用输入框焦点代替原生键盘状态。

## 页面骨架与滚动安全区

- **桌面工作区**：左侧导航表达当前模块，右侧作为完整工作区延伸至顶部，顶部与正文背景连续，弱化分隔线，不使用独立头部色块。取消与侧栏重复的模块标题及副说明，不为标题单独预留固定高度；没有必要导航或动作时直接呈现正文，仅保留原生窗口控制与拖动所需的安全区，不留下空标题栏。此布局原则适用于各材质，玻璃背景继续由主窗口统一绘制。
- **按需导航与任务上下文**：一级页面不重复显示模块名，也不统一添加面包屑；进入详情或存在实际层级时，才保留返回、简短路径等必要导航。连接名称、文件路径、会话标签及必要状态属于任务上下文，按实际需要展示，避免再叠一行通用页面标题。
- **动作就近与内容起点**：搜索、筛选和局部动作放在对应内容附近，如新建主机位于主机列表旁、日志筛选位于日志列表上方；跨区域的页面级动作可放工作区首行，每个视图最多保留 1 个主 CTA。设置页直接展示分类与配置，活动页从页签和筛选开始，SSH 工作区从会话标签和终端等实际工作内容开始；避免标题、导航、工具栏重复叠层。自动保存等常规后台成功态默认静默。
- **共享骨架与无障碍**：继续复用 `AppPageLayout` / `ToolPageHeader`，不按页面另造桌面外壳；全页保留唯一 `<h1>`，桌面端不展示的页面标题使用 `sr-only` 保留语义，且不撑起空栏。移动端及窄屏保留可见标题与必要返回，复用 `ToolPageHeader` 的单行 `[返回] · [标题与副说明] · [必要动作]`，窄屏/粗指针标题栏最低 52px。小游戏标题栏、状态与辅助弹窗继续复用 `src/features/games/engine/ui/` 原语，保留局内必要上下文与操作。
- **内容容器与滚动**：优先使用 `AppPageLayout`（限宽 `app-page-width` 72rem，画布显式 `width="full"`），间距由 `contentDensity` 控制，不要用 `contentClassName` 覆盖 `gap-*`；显式声明 `scroll="page"` 或 `scroll="content"`，每屏只设一个主要滚动容器，不在可滚动页内嵌固定高度滚动盒（虚拟列表除外）；`bottomInset="scroll"` 的内部滚动容器须带 `app-scroll-safe-end`。
- **触底加载与画布手势**：分页续载复用 `ScrollLoadTrigger`；沉浸式画布合理区分手势归属，不让 `touch-action: none` 吞掉页面滚动。

## 表面、间距、字体与图标

- **间距节奏**：页面边距 `app-page-gutter`（`0.75rem` / md `1rem`），主区域 `gap-4`（紧凑 `gap-3`），同组控件 `gap-2`，通过 `flex/grid + gap` 控制，不靠相邻 margin 拼凑。面板圆角统一 `rounded-xl`。
- **字体与输入下限**：静态仅加载 Geist / Geist Mono 与系统中文栈，其余中文字体按需触发并联动 `--font-cjk-token` 与 `--font-poetry-token`；数字与进度统一 `tabular-nums`。字段说明用 `FieldDescription`，其他说明用 `app-description`。移动端文本输入保持 `>= 16px` 防 iOS 缩放（常规 `text-base md:text-sm`，紧凑 `text-base md:text-xs`，自定义 `<textarea>` 须带 `data-slot="textarea"` 承接 `App.css` 兜底）。不要：在移动端输入框写裸 `text-xs` / `text-sm`。
- **语义色与图标**：状态色统一用 `primary`/`muted-foreground`/`destructive`/`success`/`warning` 及其柔和底色，深色与高对比度主题均需保证对比度；不硬编码 `text-white` / `bg-white`。跨模块同语义用同一图标（更多 `Ellipsis`、筛选 `ListFilter`），图标按钮必须有可访问名称。

## 控件、表单、弹窗与状态

- **直操作与表单**：速记用 `CaptureLine`，行内轻编辑用 `Input/Textarea variant="quiet"`，开关用 `Switch`，2–5 项固定模式用 `FixedToggleGroup`，多维筛选用 `Select`。完整表单用 `FieldGroup`/`Field`/`FieldLabel`/`FieldDescription`/`FieldError`，错误只用 `FieldError`（`role="alert"`）并配对 `id` + `aria-describedby`；凭据输入非受控、不回显、卸载擦除。
- **弹窗与抽屉**：短确认用 `AlertDialog`，复杂编辑用 `DialogLayoutContent`，队列/详情/预览优先 `Sheet`（桌面默认侧滑，移动端默认转为带顶置抓手与下拉关闭的底部抽屉，且按贴边方向精确分配安全区——底部抽屉不叠加 `--safe-top`）。`SheetHeader` 与 `DialogLayoutHeader` 优先启用 `showCloseButton`（并配合 `actions` 插槽）同排居中对齐，禁止靠 `pr-7` 硬留白与绝对定位关闭键拼凑。`DialogContent`、`AlertDialogContent`、`DialogLayoutContent`、`SheetContent`、`PopoverContent`、`SelectContent`、`DropdownMenuContent`、`ContextMenuContent` 与 `AppPageLayout` 默认启用 `adaptiveDensity = true`；`SheetContent` 的安全区留白固定追加在 `className` 之后；桌面弹窗宽度必须带 `md:` 前缀（如 `md:max-w-lg`）。
- **危险确认与取消**：标准与磨砂模式下，删除、清空、覆盖、停止任务等破坏性确认按钮强制 `variant="destructive"`，取消按钮统一 `variant="outline"`；液态玻璃确认按钮按下文专节区分主动删除与意外丢失，保留原有确认流程。
- **六态完整与错误分层**：整区加载（`role="status"`）、空态与失败（`role="alert"`）统一用 `StateView`；局部失败与告警统一用 `InlineErrorBanner`（支持 `tone="error" | "warning"` 与重试动作），与 `FieldError` 及 `toast` 各司其职。空态区分“暂无数据”（提供主创建 CTA）与“筛选无结果”（提供“清除筛选”）。
- **行操作双端对等**：移动端 ≤3 项用下拉菜单，4–6 项用底部弹层（`ActionListSheetContent` + `density="row"`）。

## 响应式、触控与动效

- 布局切换以 `md`（48rem）与 `useDesktopLayout` 为准，平台能力通过 `src/lib/platform.ts` 判断。不要：用窗口宽度推断操作系统。
- 窄屏与粗指针下使用**纯 rem 实体触控高度刻度**（默认 100% 比例下常规控件 `2.75rem`/44px、紧凑工具栏 `2.5rem`/40px、行内微操作 `2.25rem`/36px 并以无布局占位伪元素补足触控缓冲；随用户调整显示大小 75%/125% 等比缩放，不写死 px 下限；桌面精细指针完全保持原紧凑高度不受影响），由 `Button` 默认 `density="auto"` 与 `ui-density-adaptive` 自动承接；仅 `tests/checks/ui-guardrails.test.mjs` 显式放行的非标准容器允许 `density="default"`。不要：内联 `minHeight`/`minWidth`、往默认自带作用域的弹窗/弹层重复叠加 `ui-density-adaptive`，或把触控控件塞进写死 `h-10`/`h-11` 的移动端容器。
- **移动端控件精简策略（桌面端保持现状）**：窄屏（`< md`）工具栏、底栏与操作条不混排「纯图标」与「图标 + 文字」——图标与动作强绑定的场景优先纯图标（配完整 `aria-label` / `sr-only`），抽象语义、多态分段器与确认类按钮用纯文字，仅纵向抽屉行（`density="row"`）、空态/表单整宽主 CTA、选择器与动态状态胶囊保留图文；移动端媒体与游戏音量交由系统实体按键控制，不单独显示应用内音量滑块或按钮。
- 软键盘（`data-ime-visible="true"`）可见时同步隐藏底部导航与 `MiniPlayer`；编辑态弹窗与终端挂载禁止无条件 `autoFocus` 强弹软键盘；关键移动端状态确认可复用 `src/lib/haptics.ts`（桌面端恒为空操作并尊重 `prefers-reduced-motion`）。
- 悬停显现操作同步提供 `group-focus-within` 与 `pointer-coarse` 兜底；纯触控设备（`(hover: none)`）由 `Tooltip` 自动静默；桌面窄浮窗（如 360px 划词窗）须重置 `--ui-icon-size*` 避免误命中移动端放大规则。
- 动效服务于状态与空间变化（150–250ms），统一遵循 `src/App.css` 曲线 Token 与 `src/lib/motion.ts` / `src/components/motion/` 原语：移动端及窄屏二次确认框（`AlertDialog`）固定居中淡入淡出，不随点击位置移动。其他正面弹窗默认经触发源追踪（`src/lib/trigger-origin.ts`）克制自然地从点击按钮方向展开/收回，高频键盘入口（如 `⌘K` 命令面板）保持居中极速；移动端底部弹层走抽屉滑轨；悬停微位移限定 `@media (hover: hover) and (pointer: fine)`；所有旋转、脉冲和过渡动画必须处理 `prefers-reduced-motion`（`motion-safe:` / `motion-reduce:`、`MotionProvider`、`prefersReducedMotion()`）。折叠箭头统一“收起朝右、展开朝下”并配对 `aria-expanded`；虚拟列表响应 `useVirtualizerFontSize`。

## 液态玻璃材质规范

本节按组件职责约束液态玻璃的材质、密度、交互与扩展，适用于所有使用位置及后续新增组件。专属约定仅在 `html[data-material="liquid"]` 下生效；同一组件在标准、磨砂及各配色主题中的原有表现必须保留。液态模式使用下文的共享密度与材质，其余布局、对齐、响应式和触控安全规则沿用本文件。

- **当前适配范围**：液态玻璃现阶段只适配与验收桌面端（macOS、Windows、Linux），移动端暂不新增适配，保留已有行为。桌面窄窗口仍须处理布局收缩与显示比例变化；重点检查 Windows／Linux 右上角最小化、最大化与关闭按钮的安全区，首行导航、搜索、筛选及动作不得进入该区域，拖动区不得吞掉控件交互。

### 复用顺序与职责边界

- **先复用现有组件**：依次检查 `components/ui/`、`components/workbench/` 与现有 `components/liquid-glass/` 材质桥接，优先使用已有组件、变体、尺寸和组合方式。已有组件缺少材质能力时，在原组件或共享桥接中补齐；不要：为同一种控件新建业务专属玻璃版本，或在使用处重复覆盖高度、圆角、字体和动效。
- **确有缺口再新增**：先确认现有组件与组合无法满足，再按固定版本的 [liquid-glass skill](.agents/skills/liquid-glass/SKILL.md) 组合上游视觉原语。通用控件与业务状态分离，材质能力收敛到共享组件，通过已有语义、尺寸与变体接口使用；新增组件同样遵守本节全部约束。
- **语义由原控件持有**：保留原控件的节点、ref、焦点、键盘、标签、禁用、校验与表单语义，状态与事件仍由原组件及业务逻辑管理。玻璃层只负责绘制与必要的手势桥接，不建立第二套选择、提交或关闭状态；一次用户操作只触发一次业务动作。
- **固定来源与版本**：设计原则参考 Apple 的 [Materials](https://developer.apple.com/design/human-interface-guidelines/materials) 与 [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars)，具体尺寸与 Web 组合属于项目约定。所用组件库为第三方实现，不称为 Apple 官方组件；上游引擎保留原版，不另写玻璃、Shader 或交互控制器。来源与适配限制见 [UPSTREAM.md](src/components/liquid-glass/UPSTREAM.md)。

### 主题隔离与变更边界

- **限定生效范围**：液态专属样式与 Token 限定在 `html[data-material="liquid"]`，绘制与动效按材质模式启停；不要：修改全局基础样式、默认变体或共享布局，使液态规则泄漏到标准、磨砂及其他配色主题。液态与配色独立，极光色场只随对应配色启用。
- **保留原有 UI 与布局**：新增组件、扩展共享组件及增加包装节点，都必须保留其他主题原有的尺寸、间距、对齐、换行、响应式、滚动与触控热区，以及圆角、边框（含无边框）、背景、阴影和交互反馈。液态密度由共享 Token 控制，不据此改动容器限宽、动作位置或内容结构。
- **交互变更须明确指定**：材质适配不擅自增加、删除或移动按钮，不改变文案、可见与禁用规则、Tooltip、复制、筛选及确认流程。只有用户明确要求时才调整对应行为，例如“去掉这个按钮的 Tooltip”只允许移除指定提示，不扩大到其他按钮、其他交互或无关样式；图标按钮仍须保留可访问名称。
- **切换完整还原**：离开液态模式时卸载专属装饰与监听，清除材质临时标记，恢复目标主题原有外观与布局，不残留胶囊圆角、透明底、额外边距或动画。首次绘制、材质切换与引擎未就绪时底色及几何须连续，不闪出白色矩形，不因画布加载改变控件占位。
- **按改动前基线验证**：修改共享组件前记录受影响的外观、布局与交互，完成后核对标准、磨砂、液态及明暗配色，覆盖窄屏、粗指针、显示大小与材质往返切换；其他主题除用户明确指定的改动外须与基线一致。

### 首帧与稳定展示

- **预加载与绘制分开判断**：导航意图与 `React.lazy` 复用共享加载请求，预加载只缩短等待；控件挂载、模块已缓存或加载 Promise 完成都不代表已经绘制。适配器按原语提供真实就绪信号，静止时不绘制的原语按其初始化契约判断，不假定所有控件共用同一属性。不要：为预热材质执行业务查询或写操作、挂载第二份业务树，或用固定延时冒充就绪。
- **首屏一次稳定展示**：初次进入与分类切换只等待首屏实际可见的装饰；准备态保持页面背景、标题、导航、控件占位与绘制所需尺寸，隐藏正文时同时暂停其焦点与点击，完成后恢复。模块加载和宿主识别收敛到共享材质层，页面边界组合 `MaterialPaintBoundary`，只声明绘制代次与区域选择器；设置页继续复用 `SettingsMaterialBoundary`。共享导航不因正文页签切换反复进入准备态，绘制代次与滚动节点重绑代次分开管理。不要：用白色底板或截图遮盖准备过程，或对待绘制宿主使用 `display: none` 使其无法测量和绘制。
- **隐藏与屏幕外分开处理**：按真实装饰宿主及祖先的显示状态、布局和滚动裁切判定可见性，不能因外层控件可见就等待其中已隐藏的预览。隐藏预览、未展开面板与屏幕外控件不阻塞首屏；正文显示后，异步新增、恢复显示及滚入的控件在必要时各自保持占位并暂停交互，真实就绪后再显示，不反复隐藏整页。
- **失败与切换保持稳定**：分类、响应式分支或材质切换时隔离准备代次，清理旧观察器、帧回调、计时器、交互限制与临时标记，保留业务节点及草稿。无绘制能力、模块失败、上下文丢失或超过准备上限时，进入当前代次的可操作静态降级；超时不是绘制成功，迟到加载或上下文恢复不突然重新接管。标准、磨砂及静态辅助 WebView 不进入液态首帧准备流程。
- **连续帧验收**：防闪烁改动须结合连续帧或录屏与真实就绪采样，覆盖冷进入、缓存命中、快速切换、异步新增、屏幕外控件滚入及失败降级；同时观察超过准备上限后的稳定性，核对键盘打开／关闭、焦点返回与材质往返。沿用前节主题与布局基线检查，不仅凭最终截图、计算样式或构建通过认定无闪烁。

### 材质、容器与选择层次

- **材质选用**：普通控件采用固定上游的 `DEFAULT_SURFACE`（`hybrid`），透明按钮用 `clear` 语义，主动作可用 `tinted`。输入与对话框保留保证可读性的中性雾化；不要：为追求透明移除必要底色，或给每个输入另铺高饱和彩色色带。
- **控件取样隔离**：控件玻璃画布只读取隔离的背景色场，不折射业务文字、表单值或密钥，不让绘制层拦截原控件输入。正文在固定栏后方的模糊由下节的滚动边缘负责。
- **容器与分组**：主窗口、侧栏、标题与内容区共用连续背景。内容分组优先复用 `SurfacePanel` 等现有普通透底面板；`SettingsGroup` 沿用共享的 22px 圆角、`--settings-group-fill`、`--settings-group-edge` 与细分割线。容器宽度、组距与行高由其原有布局和内容决定；不要：把整个布局包进 `GlassCard`，在各分栏重复铺色场，或把某种内容容器的尺寸当成所有控件的固定尺寸。
- **配置容器边界**：同类单列配置容器统一复用 `AppPageContent` 的 `app-page-gutter`，内层使用 `w-full max-w-2xl`（最大 42rem）居中限宽、`gap-5` 分组；外层负责页面边距，内层负责限宽与组距，避免重复留白。材质样式不为某一使用位置另设外层宽度或边距；表格的必要横滚由自身容器承接，不据此拓宽整列配置内容。其他布局类型保留自身规则。
- **分组标题与动作**：外置标题与右侧小号动作直接复用 `SettingsGroup` 的 `title` / `action` 插槽及 `settings-group-header`，通过 `--liquid-control-height-sm` 预留小号控件的最小高度并垂直居中；有无动作及其显隐、禁用状态不改变同级分组的内容起点。标题沿用共享 13px 字号、20px 行高、`px-1` 横向留白和 `mb-1.5` 内容间距，尺寸随 rem Token 缩放；多行标题、说明与窄屏换行由内容撑高。业务样式不覆盖标题区高度、padding 或 margin，也不通过位移补偿。
- **记录列表首尾留白**：同类记录的首行、中间行和末行使用一致的最小高度与上下 padding。外置标题下的纯记录面板由记录行承担垂直留白，容器不叠加上下 padding；横向留白独立保留，含内置标题或说明的面板按区域分配。验收同时核对行高与外层容器 padding，不仅比较行高；不要通过首尾伪类压缩同类记录。
- **分组标题栏控件密度**：标题右侧的文字动作使用 `Button size="xs"` / `size="sm"`，筛选与搜索分别使用 `SelectTrigger size="sm"`、`SearchInput size="sm"`；同行控件统一采用共享小号高度与字号，桌面为 `2rem`（32px）、`.8125rem`（13px），窄屏／粗指针高度随 Token 扩展到 `2.5rem`（40px），实际搜索输入文字至少 16px。独立控件间距至少 8px，窄屏允许换行或收缩，保留焦点轮廓；标准与磨砂模式保持各自原有密度。不要：在分组标题栏使用常规／大号控件，或在业务样式中另写高度、字号及缩放覆盖共享尺寸。
- **导航与动作组**：按上述页面骨架保留的 `ToolPageHeader` 通过已有插槽承载必要导航与页面级动作，整条首行不额外铺玻璃，不为材质效果恢复重复标题或空栏。菜单触发器沿用共享 Popup，多动作组复用启用材质的 `ActionGroup`，各自只绘制一层玻璃；同级操作的图标密度、对齐、焦点与禁用反馈保持一致，不为材质效果移动动作或添加装饰按钮。
- **服务名称与复制入口**：服务工具栏保留用于识别当前设备的名称，可将名称作为地址复制入口，完整地址通过悬停提示查看；长名称允许收缩省略，确认码保留数字与复制图标，二维码采用有名称的图标入口。复制始终使用完整值，同一工具栏的复制图标方向一致，成功反馈保持原文字与占位。安全策略、连接数已在设置或内容分组表达时，不重复堆叠摘要；启停等主要动作保留文字，停止后仍保留名称与可访问状态。
- **桌面首行与返回**：一级页通过 `ToolPageHeader desktopMode="title-only"` 保留无占位的语义标题，实际首行工具栏使用 `data-window-toolbar` 复用窗口控制避让；尺寸沿用 `window-chrome.css` 的共享变量，不在页面另写 Windows／Linux 右侧偏移。工具栏位于已有 `app-page-gutter` 的容器内时，只补足剩余窗口安全区，使搜索与正文边缘对齐，避免重复添加页面留白；侧栏折叠、窄窗与显示比例变化后仍须满足避让。详情保留真实任务标题与返回；独立返回按钮需要玻璃表面时复用 `Button variant="outline"`，不为 `ghost` 按钮另建画布。
- 侧栏和可选列表的选中项复用 `MaterialLayer variant="selection"`，保留透底、明暗主题稳定的高亮与上游悬停起伏；普通行使用轻量背景反馈。浏览中的选中项与实际生效项分别表达，生效状态用柔和标签与状态点，避免只靠颜色区分。

### 滚动边缘与固定栏

- **按遮挡关系启用**：正文滚到固定标题、页签或操作栏后方时，才在对应边缘提供透明模糊；无固定底栏的页面不添加底部模糊。每个滚动视图统一管理一组边缘，避免标题、页签分别叠加模糊。参考 Apple [Scroll views](https://developer.apple.com/design/human-interface-guidelines/scroll-views) 与 [ScrollEdgeEffectStyle.soft](https://developer.apple.com/documentation/swiftui/scrolledgeeffectstyle/soft)：效果用于保持固定控件清晰，边缘不额外铺遮暗蒙层。Apple 原生默认优先使用 automatic，自定义 soft 效果须核对控件可读性。
- **正文实际延伸**：页面复用 `useMaterialScroll` / `MaterialScrollEdges` 管理固定栏测量、滚动监听与清理，业务包装只声明节点选择器和代次；设置页继续复用 `SettingsScrollArea` / `useSettingsScroll`，有独立页签与页脚时组合 `SettingsScrollEdges`。继续由 `AppPageContent` 管理页面宽度、留白和底部安全区。正文真实滚入固定栏后方，标题、页签与动作保持在模糊层上方。动态测量固定栏实际高度，随窗口、显示比例及内容尺寸变化更新；分栏保留导航起点，首屏间距与末项可见性保持稳定，不硬编码标题高度或用背景蒙层模拟滚入。
- **虚拟列表与阅读位置**：保留现有虚拟列表，复用 `useVirtualScrollMargin` 测量正文前的真实留白，并将固定栏高度交给虚拟器的滚动安全区；异步内容、显示比例和材质变化后重新测量。阅读锚点的保存与恢复使用同一个完整虚拟项包装节点，包含卡片外留白，不以内层卡片坐标恢复；进入详情返回、追加记录与材质往返后保留原记录及阅读偏移。
- **强度与过渡**：设置页采用共享 `blur(14px)`，固定栏内保持一致的模糊强度，向正文延伸 `1.5rem` 透明渐变，边缘层不另加背景填色。按距滚动起点或终点约 `2rem` 的距离连续调整透明度，对应方向无隐藏内容时强度归零，避免滚动开始时突然出现一条蒙层。上述数值为项目适配取值，Apple 文档未公开固定模糊像素；不将第三方控件自身的 blur 参数套作页面边缘标准。
- **交互与生命周期**：边缘层使用 `pointer-events: none` 与 `aria-hidden`，不接收焦点或拦截滚轮；键盘滚入正文时预留固定栏对应的 scroll padding。离开液态模式或卸载时清除专属边缘、滚动监听、尺寸观察器、临时标记与 CSS 变量；标准及磨砂模式沿用原有布局。

### 共享密度与基础控件

下表为项目确认的本地宿主密度，像素数按 100% 显示比例换算，实际使用共享 rem Token。这些是本地适配尺寸，不代表上游提供相同的官方变体；使用处通过共享组件选尺寸，不单独覆盖高度、字号或缩放。

| 项目                                                                        | 共享约定                                                                                                                        |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 常规及原大号按钮、单行字段、Select、菜单触发器、常规分段器/动作组及弹窗动作 | `--liquid-control-height: 2.5rem`（40px），窄屏/粗指针 2.75rem（44px）                                                          |
| 页面级搜索及配套筛选工具栏（含首页搜索入口）                                | `--liquid-search-height: 2rem`（32px），窄屏/粗指针随常规控件为 2.75rem（44px）；命令面板搜索头及 SSH/SFTP 右侧工作区保留原尺寸 |
| 小号文字控件                                                                | `--liquid-control-height-sm: 2rem`（32px），窄屏/粗指针 2.5rem（40px）；`xs` 行内动作保留共享的 36px 触控下限                   |
| 文字                                                                        | 常规 `--liquid-control-font-size: .875rem`（14px），小号/分组标题 `.8125rem`（13px）；移动端实际输入文字仍须至少 16px           |
| 菜单选项                                                                    | `--liquid-option-height: 2.25rem`（36px），窄屏/粗指针 2.5rem（40px）；长标签允许自然增高                                       |
| Switch 轨道                                                                 | `--liquid-switch-height: 1.5rem`（24px），宽高比 137:60，宽约 55px；与配置行内容垂直居中，保留扩展触控热区                      |
| 配置行、内容区入口行与同类管理列表行                                        | `--liquid-settings-row-min-height` 为常规控件高度加 `1.5rem`，默认最小 64px，窄屏/粗指针 68px；多行内容自然增高                 |
| 独立控件间距                                                                | 同行玻璃按钮至少 8px；相关动作进入同一 `ActionGroup`，不靠缩小间隔拼接                                                          |

- **按钮与行操作**：独立按钮复用 `Button`；需要玻璃表面的相关行操作复用 `ActionGroup` / `ActionGroupItem`，整组只有一层玻璃，组内使用普通按钮。整行已经是按钮时，右侧动作提示使用非交互图标或 `Button asChild` 组合非交互元素，不嵌套原生按钮、不重复绑定同一动作。紧凑组在桌面精细指针下为 32px 外高、2px 留白、28px 图标项；窄屏／粗指针下图标项跟随 `--liquid-control-height-sm` 扩展到 40px，外壳保留 2px 留白、外高 44px，不允许按钮溢出外壳或只增高不增宽。常规组随高度 Token，保留 4px 留白。液态工具栏组有可访问名称，Tab 进入一次，方向键在可用项间移动；不将此行为套用于 `material={false}` 的普通按钮组合。
- **动作图标与颜色**：行内启用或选用统一使用 `CircleCheck` + `text-success`；编辑用 `Pencil`，更多用 `Ellipsis`。液态玻璃下删除记录、清空历史、移除已安装资源等入口统一使用 `Trash2` 警示色图标，独立按钮用 `Button variant="destructive"`，动作组内用 `ActionGroupItem destructive`。默认状态即可识别警示色，与同排关闭等图标按钮等宽等高并垂直对齐。清空临时输入、清除搜索和关闭沿用各自图标与普通色，确认弹窗仍遵循下文的主动作规则。采用纯图标时必须有 `aria-label` 或等效可访问名称，保留原有 `title` 与 Tooltip，禁用时沿用共享禁用态。添加、保存、取消及启动／停止等明确动作保留文字；窄屏次要行操作沿用共享菜单。
- **同行尺寸与选值**：按钮、单行输入、Select 与搜索处于同一操作行时选择相同密度，通过共享组件与高度 Token 对齐外高、文字和基线。图标动作与文字控件混排时，窄窗／粗指针采用同行较大的触控下限；筛选激活、计数出现或动作进入忙碌态不改变外高。普通表单中的 `Select` 与 `SettingMenuTrigger` 常规触发器统一为最小 40px、14px 字号、20px 行高与 500 字重，共享胶囊外形；长值允许换行并自然增高。标题栏与行内微操作仍使用各自共享尺寸，不强制放大到正文主控件。
- **搜索与筛选工具栏（仅液态玻璃）**：复用 `SearchInput`、`Select`、`Button`、`Tabs` 和 `ActionGroup`，由工具栏根节点的 `data-search-toolbar` 将常规高度局部绑定到 `--liquid-search-height`。搜索、筛选下拉、分段器及同排文字／图标动作的外高统一为 32px，窄屏／粗指针统一为 44px，均随显示比例缩放；动作组内项按共享留白自然扣减。下拉触发器同步使用共享的 `0.25rem` 垂直留白，不能只改最小高度而保留撑高内容的内边距。使用现有组件尺寸，不在业务页重复覆盖高度；激活筛选、显示计数、清空、禁用和加载均不得改变外高。该标记只放在对应工具栏，不放在整页、表单或弹层根节点；弹层内容沿用自身密度。**SSH/SFTP 仅左侧主机搜索与筛选参与统一**，右侧工作区（含 SFTP 路径、目录筛选与配套动作、系统监控搜索）保留原有密度，由 `[data-ssh-workspace]` 将搜索高度绑定回常规控件高度。标准、磨砂及各配色主题在非液态材质下保留原有尺寸与行为，材质往返后须完整还原。
- **同组字段宽度**：纵向配置行右侧的单行输入与选择器采用一致列宽；备份导入的密码与导入模式统一为 `w-full max-w-full md:w-48`。窄屏堆叠时填满可用宽度，长标签与校验信息自然换行，不因控件类型形成参差宽度，也不挤出配置容器。
- **配置行高度**：配置行、内容区入口行与同类管理列表行复用 `SettingsControl`、`SettingsEntry` 等现有组合，通过 `data-settings-row` 使用共享最小行高与垂直居中规则；不因右侧为下拉、开关、状态或导航箭头而忽高忽低。标签与常规选值使用 14px 字号，长名称与地址允许收缩截断，操作组不被挤出。该约定约束外层行，Switch 轨道等较小控件保留自身比例；带说明、错误或窄屏堆叠的内容可自然增高，不使用固定高度截断。侧栏导航不套用配置行高度，不同层级的侧栏保留各自合理的宽度与导航密度。
- **显示大小与内容自适应**：上述控件、字号、行高及内部留白使用共享 rem 尺寸，随应用显示大小同比变化；例如 125% 下常规控件为 50px、Switch 轨道为 30px。40px 基准只约束常规单行控件，文本域、带上下附加区的输入组及多行配置内容保留自然高度；窄屏和粗指针沿用表中触控下限。不要：混用固定 px 导致文字与控件缩放失配，或把多行内容压进固定高度。
- **输入与候选**：完整表单复用 `Field` 系列、`InputGroup`、`PasswordInput` 和 `CandidateInput`；原有单行 `Input` 需要完整字段材质时使用 `MaterialInput`。原生输入节点继续持有值、ref 与事件，材质往返保留同一节点、草稿、焦点和选区；校验使用 `FieldError`，表单内删除、目录选择等非提交动作显式设置 `type="button"`。普通输入沿用固定上游 `GlassInput` 的中性材质与 `swell=false`：hover 不膨胀，聚焦与按压仍有反馈；这与按钮起伏、Select 融合展开的差异是预期行为。候选面板没有实体触发器时使用共享整面玻璃，保留输入法、搜索和键盘选择语义。
- **交互绘制空间**：滚动与裁切容器须容纳 hover、按压回弹及焦点外沿，不能只按控件静止矩形或透明画布的完整尺寸计算。桌面 `DialogLayoutBody` 自动使用 `data-material-scroll-gutter` 与 `--liquid-control-draw-gutter: 0.75rem`，等量负边距和内边距借用面板既有留白，保持正文对齐；正文额外排版留白放在内层内容，避免覆盖共享绘制边缘。带二级触发器的菜单将同一留白保留在选项滚动视口内部，防止滚动文字越出玻璃。仅焦点外描的 `0.375rem` 留白不能代替动态外沿验收。固定工具栏与实际列表分别管理边界，两轴 overflow 同时检查；保留文字截断、表格横滚和 Popup Portal。不要：在控件本体裁掉光学反馈、取消 hover/焦点，或依靠 z-index 掩盖祖先裁切。
- **Tabs 与单选分段**：页签复用 `Tabs` / `TabsList` / `TabsTrigger`，筛选单选分段复用 `FixedToggleGroup` / `FixedSelect` 的 `materialSize` 接口，保持各自原有语义。两者共用中性 hybrid 轨道、单层选中底色和滑动 `GlassLens`。常规外高随高度 Token，轨道留白与间隔各 4px，选中项高度为外高减 8px；选项仍用文字，计数随文字颜色。不要：给轨道、透镜和选中项反复套玻璃，或为每个页面另写滑动背景。
- **Switch**：复用共享 `Switch`，轨道采用表中的 24px 比例，与 40px 常规控件协调；保持固定上游的 137:60 宽高比例、滑块比例与透镜反馈，画布未就绪时的控件几何一致。宿主及包装通过 flex 对齐，使轨道、滑块与标签共享垂直中心，避免行内基线留下额外底部空间；窄屏保留扩展热区，不把轨道本身放大到 40px 或 44px。点击、空格、标签和拖动均操作同一状态，每次手势只提交一次。不要：仅给原开关添加圆角或透明底来代替液态实现，或用负外边距、垂直位移补偿布局偏移。

### 内容表格、标签与筛选

- **用途与语义**：多条记录需要按列扫描、比较属性时使用表格，优先复用共享 `Table` 系列；保留原生 `table / thead / tbody / th / td`、可访问名称，以及与实际结构相符的列标题、行标题和分组关联。只读内容不增加整行点击或键盘停靠点，交互仍由格内控件承接；不要：为材质效果改成无表格语义的布局，或把只读列表升级为需要方向键编辑的交互网格。
- **内容表面**：表格与矩阵使用普通内容表面，单一外框、柔和横向分隔线、低对比表头和分组底色；悬停与行内控件聚焦提供轻量反馈。已有分组容器承载外框时，内部表格不再套框。不要：给每行、每格叠加玻璃，增加竖向网格，或把本地组合称为 Apple 官方“液态玻璃表格”。
- **密度与列布局**：常规正文 `0.875rem`（14px）、表头 `0.8125rem`（13px），单元格留白可复用 `0.75rem 1rem`。行高由文字、留白和格内控件共同决定，不套用 40px 控件高度或 64px 配置行高度；分组标题可更紧凑，长内容自然增高。名称与说明按内容对齐，权限等短标记与对应表头对齐，操作列为原有按钮及热区保留空间。
- **长内容与滚动**：共享 `Table` 的 `table-container` 承担横向滚动；原生矩阵在自身容器承接，不在外页叠加横滚。由外页负责纵滚的内容表格，不因行内玻璃画布的光学外沿产生内层纵滚；确认溢出来自装饰后，在对应容器约束纵轴，保留必要横滚、菜单与焦点反馈，不全局禁用表格滚动。搜索与筛选可换行或并排收缩，长名称可收缩截断并保留原有完整内容查看方式。不要：通过压缩字号、隐藏必要列、挤出操作或裁掉焦点轮廓维持单行。
- **静态权限与状态**：使用普通文本、共享 `Badge` 的轻底色标签或带可访问说明的状态图标；状态点配合文字，不只靠颜色区分。已授权、部分授权与未授权应有明确读屏名称，汇总权限不伪装成可编辑选框。不要：用禁用 `Checkbox` 展示只读状态，或给静态标签添加按钮式玻璃、流动文字及 `GlassBadge` 公告动效。
- **行内复制与菜单**：调用名、地址等内容沿用原文本与 `CopyButton`，动作名称包含对应对象，复制反馈不改变按钮占位或表格行高；需要保留文字的工具栏复制动作使用 `preserveLabel`，仅更新图标与无障碍反馈。详情的固定动作放标题栏，摘要与元信息复用普通 `SurfacePanel`。更多操作复用共享菜单，保留原有可见性、禁用条件与确认流程；不要：为每个单元格新建一组玻璃按钮，或让复制、菜单事件触发行级动作。
- **搜索与筛选**：复用 `SearchInput` 和 `Select`；搜索在液态模式组合已有字段材质（`materialVariant="field"`），数据与筛选逻辑仍由原功能持有。字段搜索的水平留白使用 `1rem`，参考固定上游 40px `GlassInput` 的 16px 留白；图标与文字间距沿用共享组件的 `0.5rem`。这是项目适配约定，Apple 的 [Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) 未规定图标距边框的固定像素值。材质标记仅供绘制，不得让普通输入组的内边距覆盖搜索图标布局。不要：为材质效果换成另有独立结果面板的搜索控件，或改变原有复制、菜单及筛选行为。
- **范围日历**：复用共享 `Calendar` 保留日期网格、范围状态及键盘操作；月／年选择和月份导航组合共享 `Select` / `Button`。日期格使用静态内容表面，圆形选中端点配连续轻量范围底色，精细指针 hover 提供轻反馈；键盘保留 `focus-visible`，鼠标选中不叠加键盘焦点环。日期格不逐个铺玻璃或另建选择状态，尺寸随共享 Token 与显示比例变化。

### 复选框与权限矩阵

- **用途与复用**：表单中可独立勾选的多项选择复用共享 `Checkbox`；立即生效的开关设置沿用 `Switch`。保留原 Radix 节点、标签关联、选中、未选中、禁用、焦点、空格切换和表单语义，材质不另建选择状态或事件控制器。
- **可见尺寸与热区**：使用 `--liquid-checkbox-size: 1.375rem`（22px），参考固定第三方上游默认 md；圆角 `0.375rem`、勾选标记 `1rem`，由共享材质样式提供。沿用原伪元素扩展点击区域，100% 显示比例下至少 44×44px，其他比例随共享 rem 尺寸缩放。不要：通过 `transform: scale()` 放大选框，在业务表格另设尺寸，或让选中状态改变外部占位。
- **标签与点击**：有可见标签时正确关联原控件；矩阵中每个选框的可访问名称同时包含行对象与列含义，如“模块名 + 权限名”。点击标签、选框或扩展热区以及键盘操作均只切换一次；不要：同时给整格、标签和选框绑定相同切换逻辑。
- **矩阵结构与对齐**：权限矩阵是普通表格内放置共享选框，使用 `FieldSet` / `FieldLegend` 命名权限组，并保留列标题及必要的说明。行对象靠文字侧对齐，权限列及选框居中；行列留白须容纳完整热区与焦点反馈，扩展区域不相互覆盖、不串到相邻权限，也不被容器裁切。窄窗由矩阵自身横向滚动，不缩小选框换取列宽。
- **依赖与动态反馈**：权限依赖、忙碌禁用、校验与提交仍由业务持有，通过说明表达前置条件及实际生效范围；材质适配不新增全选、自动授权或保存行为。勾选只更新原有状态与预览，保持矩阵几何、弹窗外高和页脚位置稳定；动态预览按下文弹窗规则管理占位与滚动。

### 下拉、菜单与长列表

- Select、菜单和带实体触发器的 Popover 复用共享 Popup，按实际触发器定位，保留上游融合开合与退出，不另叠白色背景板、重复箭头或位移动画。带二级菜单的父项放在同组末尾，接受展开时触发项融入面板的上游效果，不用占位副本伪造原项。
- 表单型 Popover 的内容容器与分组分别接入共享 `data-glass-list` / `data-glass-item` 入场协议，确保文字、Switch、分段与日期网格随面板出现；不在业务组件添加延时显隐或第二套入场动画。
- 嵌套 Select 沿用共享中性透明材质。`data-glass-fill` 仅用于确需实底的表面，不作为稳定取样的通用修补；玻璃画布接管宿主底色时直接移交背景，不对背景色做透明度过渡，避免子控件读取接近全透明的中间帧而误判明暗。
- 当前本地密度下，面板圆角 20px、内边距 6px，选项圆角 14px、内边距 `8px 12px`；尺寸统一由共享材质样式提供。二级面板使用同类材质和动画，通过 Portal 避免被父面板裁切，并保持键盘导航与焦点归还。
- 少量选项随内容自然长高；多选项在面板内部滚动，Select/候选列表通常限高 18rem，并受可用视口限制，菜单同样不得越出可用高度。滚动的是选项区，外层融合材质和触发器定位保持稳定，键盘选中项可滚入可视范围。

### 弹窗、响应式与动效

- 编辑复用 `DialogLayoutContent` + Header / Body / Footer，二次确认复用 `AlertDialog`。同一中性玻璃面覆盖标题、正文和底部，页脚不另铺实色板；桌面短表单参考宽 28rem、确认框 20rem，居中面板圆角 38px、内边距 `23px 22px 14px`，均由共享组件控制。不要：把高度透明的控件材质直接铺成整个弹窗。
- 关闭入口与标题同排，复用 40px 的共享 clear 玻璃图标按钮，并承接共享触控下限。遮罩使用共享液态变量对应的 30% 黑色、无额外模糊；使用处不重复硬编码遮罩颜色。
- 页脚取消在前、主动作在后，取消为 quiet 柔和底，主动作采用共享 `--material-dialog-primary` 的 systemBlue 实底。用户主动选择删除后，最终确认使用 `default` 主动作；关闭草稿时的“放弃修改”等意外丢失使用 `destructive` 红字。列表删除入口仍为红色图标，不能据此把所有确认按钮统一刷红。
- 外层按可用窗口、安全区及原生可视高度约束；网格轨道可收缩，标题与页脚不收缩，只有 `min-h-0 overflow-y-auto` 的正文滚动。矮窗口、字号放大和长表单中，关闭、取消及提交始终可见；窄屏沿用底部抽屉与分段表单。跨越 `md` 时保留同一编辑状态与凭据输入节点，二级确认置于父弹窗上方，返回继续编辑后保留草稿。
- 动态预览的数量变化只更新预览内容，不推动弹窗外高或底部动作位置。短预览可使用由组件统一管理的有界占位，空态保留同等空间、超出后内部滚动；不将整个表单拆成多层固定高度滚动盒。矩阵独立处理必要的横向滚动，按钮和输入仍沿用共享密度。
- 帮助、编辑与确认弹窗关闭后将焦点归还实际触发按钮；头部动作经 Portal 呈现时，事件、禁用状态与弹窗仍由原功能持有，页面外壳只提供展示插槽。切换分类或卸载页面时移除对应动作，避免按钮残留、重复注册或另建一份业务状态。
- 仅需纵向滚动的容器复用 `AppPageContent horizontalScroll={false}` 管理边界，避免玻璃画布的光学外沿产生横向滚动条；正文先正确收缩，不以裁切掩盖真实控件越界，也不在按钮本体裁掉光学反馈。
- `SheetContent` 只管理外壳与系统安全区，正文沿用内层留白与滚动容器，至少容纳共享绘制边缘；不把字段直接贴在面板四边，也不在已有正文留白外重复叠加整面内边距。
- 按钮起伏、透镜滑动与 Popup 融合由固定上游原语负责，Dialog 的居中缩放与窄屏抽屉滑轨由共享 Motion 桥接。保留完整退出后再卸载，异步状态变化时保持面板高度连续；遵循减少动态效果偏好，不给所有控件强加同一种 hover 缩放。

## 交付前自检

- [ ] 无卡片套卡片、单选项假下拉、多余外框按钮；固定高度内部滚动仅用于虚拟列表和液态专节允许的有界动态预览
- [ ] 桌面工作区背景连续，无重复模块标题、独立头部色块或空标题栏；必要导航按层级出现，任务上下文与就近操作完整，窗口控制与拖动安全区不被遮挡
- [ ] 全页唯一 `<h1>`（`ToolPageHeader`，桌面不展示时保留 `sr-only` 语义且不占位），移动端及窄屏标题与返回清晰；表单 / 局部 / 整区错误分别使用 `FieldError` / `InlineErrorBanner` / `StateView` 且均带 `role="alert"`
- [ ] 桌面弹窗宽度带 `md:` 前缀，危险确认与取消按钮符合当前材质规则；液态模式区分主动删除的主动作与意外丢失的红字动作
- [ ] 空态有主 CTA，筛选无结果有“清除筛选”，错误/断连/缺依赖有就地恢复出口
- [ ] 动效与过渡均处理 `prefers-reduced-motion`
- [ ] 双端操作对等（悬停行操作带 `pointer-coarse` 兜底），移动端输入框 `>= 16px`，浮层互不遮挡，触控热区未被手写样式压过
- [ ] 优先复用已有组件、变体与材质桥接；新增组件有明确缺口，遵守相同密度、语义与主题隔离规则
- [ ] 中英文文案走 Lingui 且无缺失，明暗与 5 套内置主题均清晰可读；标准、磨砂及其他主题的原有 UI、布局与交互对照改动前基线无意外变化，材质往返切换完整还原
- [ ] 液态控件使用共享密度，同类分组标题与选值字号一致，Switch 与标签垂直居中，显示大小变化后控件、字号及行高同比缩放
- [ ] 同类单列配置容器的限宽、边距与组距一致；分组标题区不随小号动作显隐而跳动，侧栏导航不套用正文配置行尺寸
- [ ] 表格语义、表头与状态说明完整，横滚留在表格内，装饰不引入内层纵滚；权限选框名称包含行列含义，扩展热区互不覆盖，勾选不推动弹窗及页脚
- [ ] 按钮位置、文案、Tooltip、可见与禁用规则及确认流程仅有用户明确指定的变更，图标按钮保留可访问名称
- [ ] 液态模式无白色底板闪现、重复玻璃层或装饰导致的横向滚动；首帧改动有连续帧证据，异步／屏幕外控件各自就绪且超过准备上限无误降级；长菜单内部可滚，二级面板材质与动画完整
- [ ] 正文真实滚入固定栏后方，标题与动作清晰，透明边缘随滚动连续变化；无固定底栏不绘制底部模糊，滚动首尾及材质切换无蒙层或监听残留
- [ ] 矮窗口、长表单和显示比例变化后关闭/取消/提交仍可见，跨断点不丢草稿，启用与删除图标保留可访问名称

## 参考入口

- 工作台与动效原语：`src/components/workbench/`、`src/components/motion/`、`src/lib/motion.ts`、`src/lib/trigger-origin.ts`
- 页面骨架与标题栏：`src/components/AppPageLayout.tsx`、`src/components/ToolPageHeader.tsx`
- 设置页滚动材质：`src/features/settings/SettingsScrollArea.tsx`、`src/features/settings/use-settings-scroll.ts`、`src/features/settings/settings-material.css`；固定页签与页脚组合参照 `src/features/settings/backup/BackupPage.tsx`
- 共享滚动材质与虚拟列表：`src/components/workbench/MaterialScrollEdges.tsx`、`src/components/workbench/use-material-scroll.ts`、`src/components/workbench/use-virtual-scroll-margin.ts`；页面组合参照 `src/features/activity/ActivityMaterial.tsx`
- 模块真相源与命令面板：`src/lib/module-metadata.ts`、`src/features/command-palette/CommandPalette.tsx`
- 壳体与浮层协调：`src/features/navigation/NavigationRail.desktop.tsx`、`src/features/navigation/BottomNavigation.mobile.tsx`、`src/store/dock-offset.ts`
- 主题与外观同步：`src/App.css`、`src/themes/presets.css`、`src/lib/color-theme.ts`、`src/lib/initial-appearance.ts`
- 速记条与主从工作台：`src/features/todo/TodoTool.tsx`
- 表单校验：`src/features/todo/TodoItemDialog.tsx`
- 行操作双端参照：`src/features/ssh-sftp/components/sftp/SftpRow.tsx`
- 液态玻璃基础控件：`src/components/ui/button.tsx`、`src/components/ui/action-group.tsx`、`src/components/ui/input-group.tsx`、`src/components/ui/switch.tsx`、`src/components/ui/tabs.tsx`
- 内容表格与多选组合：`src/components/ui/table.tsx`、`src/components/ui/checkbox.tsx`、`src/components/ui/field.tsx`、`src/components/CopyButton.tsx`；权限矩阵组合参照 `src/features/mcp/McpCredentialEditor.tsx`
- 液态玻璃共享桥接：`src/components/liquid-glass/surface/`、`src/components/liquid-glass/popup/`、`src/components/liquid-glass/dialog/`、`src/components/liquid-glass/lens/`、`src/components/liquid-glass/switch/`
- 液态玻璃首帧：`src/components/liquid-glass/preload.ts`、`src/components/liquid-glass/first-paint.ts`、`src/components/liquid-glass/paint-fallback.ts`、`src/components/workbench/MaterialPaintBoundary.tsx`；设置页协调：`src/features/settings/SettingsMaterialBoundary.tsx`
- 液态玻璃来源与共享样式：`src/components/liquid-glass/UPSTREAM.md`、`src/themes/liquid-glass.css`、`src/themes/liquid-glass-panels.css`、`src/themes/liquid-glass-buttons.css`、`src/themes/material-controls.css`、`src/themes/material-overlays.css`
