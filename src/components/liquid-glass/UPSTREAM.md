# 液态玻璃依赖

控件密度按用户确认采用本地 40px 折中比例（仅新增桌面适配，移动端保持现状）：常规及原大号按钮、Select、单行字段、搜索、分段器/动作组与弹窗动作共用 rem 尺寸变量，常规文字 14px，菜单选项最小 36px，设置分组标题 13px；已接入桌面的精细指针窄窗保留常规密度，粗指针保留触控密度，未接入处沿用既有行为。Switch 轨道使用 1.5rem（24px），保持官方 137:60 比例，并去掉行内基线留白以与标签垂直居中。这是本地宿主的尺寸适配，不代表上游 GlassSelect 提供 40px 变体。固定源码、玻璃材质与融合动效保持不变，标准与磨砂不受此规则影响。

基础控件同时使用同一固定提交的 GlassLens。官方 skill 安装在项目 .agents/skills/liquid-glass，来源、提交和 ref 由 skills-lock.json 记录；pnpm skills:sync 沿用锁定 ref 恢复。

复杂控件在同一版本增加 GlassPopupAnchor、GlassPopupSurface 和 useGlassPopup。Select、DropdownMenu 与带实际 Trigger 的 Popover 保留 Radix，官方画布通过 portal 进入原节点；项目仅映射 data-state 与装饰退出保留，不模拟选择或写操作。键盘和减少动效沿用上游处理。Radix Presence 的宿主保留动画由官方子层收回后结束，1.5 秒为绘制异常时的退出上界。标准模式没有这些画布或注册标记。

Popup 与 Card 没有专用 backdrop 参数，因此页面取样只开放独立装饰色场；应用根、所有门户及后来加入的 body 子节点均由 data-glass-skip 排除，**不折射真实业务内容**。引用计数归零后恢复原标记。Select 与主、子菜单由外层玻璃负责融合开合，内层选项容器限制高度并独立滚动，保留键盘定位。子菜单通过 Portal 避免父面板裁切，父触发项遵循官方融入面板的效果。无匹配实体触发器的 Popover 与候选输入浮层使用共享 GlassCard 整面材质，右键菜单保留 GlassLayer。

Dialog 和 AlertDialog 的装饰面使用原版 GlassCard 与固定上游 GlassDialog 的公开 tint、blur、optics 参数，整面覆盖标题、正文和操作区；原 Radix 持有焦点、关闭及事件，motion 适配官方居中缩放。模型管理的 Sheet panel 变体复用同一个 MaterialDialogSurface，保留悬浮圆角、窗口边距、右侧滑轨和正文内滚动，内部卡片与已确认设置页共用材质规则。模型侧栏容器保留页面独立装饰色场；已接入桌面液态页的模型按钮显式 materialBackdrop="scene" 与同级动作共用纯装饰色场，不叠加不透明 popover 白板；已接入桌面液态管理面板的 Select trigger 同样移除不透明 popover 底色，沿用原版清透取样；范围外保持原中性 trigger，正文与输入始终排除取样。清透背景的面板可通过 Button 的 materialBackdrop="scene" 与工具栏共用页面纯装饰色场，仍排除真实内容，其他使用处保持默认取样。Select 的底色不参与 CSS 过渡，避免官方重新读取颜色时得到透明中间帧。已接入桌面液态 Select 通过本地 MaterialPopupSurface 发布触发器布局宽度，菜单不用包含光学缩放的 Radix 测量值作为 min-width，避免宽度反馈和 ResizeObserver 循环；材质切回时清理变量及观察器。GlassCard 的原版首帧类名显式纳入 Tailwind 扫描；液态 panel 在入口出现时预取材质；已接入页面的 Portal 在最终位置等待面板和控件实际绘制就绪后入场，未接入入口保留原有装载路径，并用官方 followGlass 跟随位移，停稳后自行休眠。液态 Dialog、AlertDialog 与 Sheet 蒙层统一为 30% 黑色、无额外模糊，按官方 200ms 入场、150ms 退场；panel 生命周期由 Motion 持有至完全滑出，避免蒙层 CSS 动画结束后闪回。其他 Sheet 保留已有适配路径；日历范围、日期滚轮、Tooltip 和 Sonner 使用静态材质。未引入 UI SDK、上游交互控制器、GlassDateReel 或第二套通知状态。

按钮、输入组、搜索、滑块手柄和选框保留 MFTP/Radix 节点，在其中组合 GlassLayer。普通按钮和输入组采用固定上游 GlassButton / GlassInput 的默认 DEFAULT_SURFACE（hybrid）组合，仅主按钮用 tinted；输入组沿用 GlassInput 的 tint .74、blur 3.5 和原版 OPTICS，不使用项目彩色色带。Popup 同样沿用官方默认材质。弹窗页脚按 GlassDialog 使用 quiet、systemBlue 实底主动作与红字 destructive。Switch 组合原版 drawTrack、透镜物理和 useGlassCanvas，按官方 137:60 比例适配现有高度；读取原 Radix 的状态、尺寸以及手势桥接的按压和拖动位置；沿用上游拖动阈值、速度窗口与落点规则，释放时仅通过原节点提交一次，Radix 继续持有状态、表单和键盘语义。Tabs 和单选分段器组合 GlassLens 与常驻 GlassLayer，液态时替换原 Motion 胶囊；线型 Tabs 继续使用原下划线。GlassLens、按钮与输入组只读取隔离的装饰色场，选框等原 control 变体只读取自己的专用色带。触屏桥接只消除拖动后的兼容鼠标点击。应用入口预先声明 CSS 层顺序，避免 React 19 提升上游样式后让重置层覆盖原组件内边距。

本地适配按组件放在 dialog/、popup/、switch/、lens/ 和 surface/；材质权限、异常边界和取样隔离位于目录上层。官方源码完整保留在 vendor 包内，本地组件不是上游文件。独立输入、文本域、长徽章、进度和工作台采用静态表面；需要完整表单材质的输入复用共享 InputGroup，原生 input 的 ref、校验、密码和事件仍由原组件持有。InputGroup 沿用官方 GlassInput 的 swell=false，不在 hover 时膨胀；可编辑候选输入也保持这一行为。普通玻璃按钮的 hover 起伏与 Select 的融合展开分别沿用对应官方原语，不给所有表单控件叠加同一种缩放。

显式启用 `Slider materialVariant="glass"` 时，现有 Radix 滑块通过 `MaterialLayer` 组合原版 GlassLayer，复用中性按钮材质与真实手柄的按压反馈。宿主尺寸参照固定上游 RangeSlider 的 sm 静止比例，保留连续调值及无障碍语义。该组合没有引入 RangeSlider 的 UI SDK 控制器或重写透镜物理，其他滑块维持原有路径。

首帧约束见 [DESIGN.md 的“首帧与稳定展示”](../../../DESIGN.md#首帧与稳定展示)。共享 preload 提供导航意图与 React.lazy 共用的缓存请求，first-paint 负责宿主识别和就绪判定，paint-fallback 提供静态降级上下文；设置功能内的 SettingsMaterialBoundary 负责正文展示与分类／断点代次，不在共享层耦合业务页面选择器。固定包未导出 engine，不跨越包导出边界预热。

适配器在懒加载前声明 data-material-paint，GlassLayer / Popup 以上游 data-glass-ready 为准，Switch 在官方 draw 返回并完成同帧 present 后的下一帧移交，静止 GlassLens 只等待初始化和实际存在的轨道。准备态保留尺寸与绘制，只隐藏正文；屏幕外及异步出现的控件各自隐藏并暂停交互至就绪，不重新隐藏正文。可见性按实际绘制宿主判定：CSS 已隐藏的预览不参与等待，也不启动外层可见控件的失败计时；重新显示时重新准备。准备失败、超过 4 秒或已显示装饰丢失就绪信号时，当前分类代次卸载装饰并保持静态；迟到模块不能重新接管。标准、磨砂及辅助 WebView 不执行此流程。

新增密度和间距规则仅在桌面平台、液态材质、显式 `data-liquid-page` 三者同时成立时生效。页面入口复用 `LiquidPageScope`，共享 Portal 按 React 上下文在实际内容节点延续页面资格，不继承主栏标记；标准、磨砂、移动端与未接入页面沿用既有行为。共享组件新接口默认关闭。

桌面主工具栏通过局部 `data-liquid-toolbar`（`ToolPageHeader` / `AppPageLayout` 的 `liquidToolbar` 默认关闭）统一为 2.5rem（40px）、.875rem（14px），精细指针窄窗仍为 2.5rem，粗指针为 2.75rem（44px）。桌面搜索高度跟随常规 Token，小号 Token 保留 2rem（32px），正文小操作不整体放大。独立玻璃图标按钮补齐常规／小号的宽高映射。主栏 ActionGroup 外高 40px、留白 4px、内项 32px，正文紧凑组外高 32px、留白 2px、内项 28px；链接与按钮共用同一几何，不增加玻璃层。工具栏标记不影响搜索内部按钮或 Portal 内容，Portal 内独立搜索栏需显式接入。

共享页面留白/逻辑行距/控件间距分别为 1rem/.75rem/.5rem，组合区域不重复叠加纵向留白，保留内部 4/6px 和结构 gap:0。Windows/Linux 外壳继续提供固定 138×44 逻辑像素安全区，页面只使用共享变量。最小桌面按 880×560 及系统/90%/110% 验证，系统 DPI 与浏览器模拟分别记录。

`MaterialInput desktopOnly`（默认 false）供新接入桌面字段使用，保留原生 input 的 ref、草稿、选区和校验。媒体压缩/缩放复用已有 `Slider materialVariant="glass"`，只在所属桌面液态页显式开启并预留绘制空间。Tooltip 的 `liquidMode` 默认 off，必要纯图标入口可在已接入桌面液态页显式 essential，首次延迟 500ms，保留键盘/Esc 并移除重复原生 title；其他位置保留原有行为。

同一作用域内的宿主形态继续按语义分层：单行胶囊，菜单/选项圆角 1.25/.875rem、选框 .375rem、内容面板 1.375rem、居中弹窗 2.375rem，贴边抽屉保留原形态。密度层将居中弹窗内距与页脚几何换算为 rem，并协调主栏/正文独立图标 1/.875rem、文字行高 1.25rem；全圆角哨兵、1px 细线和引擎光学常量保留，不修改上游绘制参数或组件引擎。

输入组的 GlassLayer 通过 portal 挂在真实 InputGroup 宿主，保留上游按压光照且不增加覆盖输入的交互层。显式设置 size 的默认 Tabs 采用官方 hybrid 轨道、GlassLens 和单层选中底色，桌面正文小号外高为 32px，常规和原大号采用共享 40px 基准，主工具栏小号也采用常规密度。小号轨道同步重置 min-height，避免被通用最小高度撑大；精细指针窄窗保持常规密度、粗指针保留触控密度，移动端和未启用这一组合的 Tabs 沿用既有规则。共享 ActionGroup 按官方 ButtonGroup 由整组绘制一层 clear / hybrid 玻璃，内部保留普通按钮，并由 Radix Toolbar 提供单一 Tab 入口及方向键导航；删除操作只将图标标红。标准模式卸载这些装饰并恢复原布局。

Dialog 与 AlertDialog 外层使用可收缩的 grid 轨道，正文独立滚动，关闭和页脚操作保持可见；可用高度沿用 app-viewport 与安全区。AI 页在跨越桌面断点时保留同一配置组件和编辑草稿。其页面滚动容器显式只允许纵向滚动，并在带边距的内容边界裁掉玻璃画布的额外绘制范围，避免装饰产生横向滚动条；其他页面的滚动策略不变。

使用 [Liquid Glass UI 固定提交](https://github.com/bilalgursen/liquid-glass/tree/64e81488d06060c6e5d3a4625a25d8fcf31afc0b) 的 `GlassLayer` 与 `GlassSurfaceProvider`。本地包 `@mftp/liquid-glass` 只声明 React 19 对等依赖。业务入口通过 `MaterialLayer` 按需加载 `LiquidSurface`，划词窗口使用静态材质。宿主尺寸、语义、事件、焦点由原控件持有。

`backdrop` 限制折射与反射的根元素，`except` 只允许专用背景及色带。该子树不接收外部内容。两级桌面导航的 MaterialLayer selection 与主侧栏 search 变体沿用 P0 样板 GlassLayer 参数，取消内部彩色色带，仅允许 body 和独立装饰 scene；与 Popup 共用页面取样隔离，不读取导航文字或业务内容。selection 沿用官方悬停起伏，search 保持静止。保留装饰层的静态底色，只有官方引擎报告就绪后才由画布接管。应用不读取画布。标准模式卸载所有装饰层，官方共享引擎在首次使用后按页面生命周期复用。

selection 与 search 通过官方 `--glass-tint` 明确跟随主题：浅色为白色，深色 selection 使用 P0 的 `#1e538d`、search 使用默认黑色。避免材质热切换时把原选中底色的过渡帧误读为深色玻璃，初始化与 hover 后保持同一色调。

## 归档与许可

[官方源码归档](https://api.github.com/repos/bilalgursen/liquid-glass/tarball/64e81488d06060c6e5d3a4625a25d8fcf31afc0b) 的 SHA-256 为 `6af232cce23af07ed73a7b36c6a11da3413c06b83a43e98fad01c7c206a64d84`。`vendor/liquid-glass-64e81488.tgz` 包含本地包描述、原版 MIT 许可及下列未修改的文件。正式产物另含 [MIT 许可及内部引用声明](../../../public/liquid-glass-LICENSE.txt)。

| 上游文件                           | SHA-256                                                            |
| ---------------------------------- | ------------------------------------------------------------------ |
| `glass-layer.tsx`                  | `6f82ac8790566b2a9f18a6748c185de0279bac47b2a51a5921bfa468b74bfd4f` |
| `glass-surface.tsx`                | `42f5d19f47fca7072c5a8fb3f1ae89a888f51178609a18ca018256538b058ae6` |
| `glass-lens.tsx`                   | `523e4659cf591ec359b53fb95e03907f68b6738e5b3db215f14566cf3faf3927` |
| `glass-popup.tsx`                  | `f25de3cfa324ce4b4fcc7b7fc25894b57a3d115e4237f6d3c7ce62cf29668dbd` |
| `glass-card.tsx`                   | `63bd5c96db4aa2a6d7e8a79ea6f96bb759c034b8f413e86cf6d9b58f481cef34` |
| `engine.ts`                        | `ae9654fe90a934a04585d55bc163e12a79a29ff71e3d38babd2f16fef228c1a2` |
| `dom-snapshot.ts`                  | `06d3fde2cf1e9450a0f80a1a8953b4a59b6e09b92e3d244d2d5ac90748d15292` |
| `glass-adapt.ts`                   | `568180d16ff7cb20806bc43903e2e930cfe49b3b69d4f7fe0e17ab422bb538b6` |
| `controls/glass/draw.ts`           | `a2dda8280fbe9842120adfeb660a65a0e8e61909b314ed78c23637d43ff99d49` |
| `controls/glass/physics.ts`        | `bff75e98981989b20adf305e28983ed0adccee2223ef97573b109749f16c62f4` |
| `controls/glass/refractionMap.ts`  | `86f98c3e53bf21bf381b108479f1f7555f8228a841668adf8b640f99d2294988` |
| `controls/glass/runtime.ts`        | `2096c60f9779277985fa278f64bd3abfbc9b746ae06446b7c92d4491cfab60cd` |
| `controls/glass/tokens.ts`         | `c627c1be17e2ef26489eba8df7559d3acecf9e7da202f7e66b8df76c373a2d84` |
| `controls/glass/useGlassCanvas.ts` | `0e7f0c0db01b12f7631379e66abe9eb25a1e4cb7d1fdc639c3010ede7101e6c8` |

在仓库根目录运行 `python3 scripts/package-liquid-glass.py <下载的归档路径>` 可重新生成依赖和许可。日常构建由 pnpm 使用仓库内的包和锁文件。升级时先核对上游 skill、依赖闭包、许可、取样及上下文丢失行为，同步更新脚本、文件校验、包版本和锁文件，重新检查懒加载与布局回归。

局部密度不依赖包装后的 data-slot、装饰存在或 ready 状态；Button 稳定语义保持关闭、Tooltip/asChild 触发器、静态降级与正常控件同高。管理标题动作 2.5rem/14px（图标 1rem），正文小动作 2rem/13px（图标 .875rem），字号和行高均以 rem 表达。MaterialDialogSurface 在 lazy 之前声明 dialog 绘制标记，由内部原版 GlassCard 的 data-glass-ready 判定实际就绪。MaterialPortalBoundary 和 MaterialEntrance 只协调本地宿主、焦点和入场时机，不修改上游渲染、光学或物理。外壳的系统尺寸变量向 body Portal 发布；新增安全区布局仍仅限显式已接入的桌面液态区域。共享 MaterialInput 用于 MCP 已接入字段，材质往返与降级保留同一个原生节点。翻译历史与模型面板保持在工具栏之外的稳定位置，标题/语言栏只重排入口，面板不会随材质变化重挂；通过当前入口 ref 恢复关闭焦点。
