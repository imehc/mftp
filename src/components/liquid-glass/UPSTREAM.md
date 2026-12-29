# 液态玻璃依赖

基础控件同时使用同一固定提交的 GlassLens。官方 skill 安装在项目 .agents/skills/liquid-glass，来源、提交和 ref 由 skills-lock.json 记录；pnpm skills:sync 沿用锁定 ref 恢复。

复杂控件在同一版本增加 GlassPopupAnchor、GlassPopupSurface 和 useGlassPopup。Select、DropdownMenu 与带实际 Trigger 的 Popover 保留 Radix，官方画布通过 portal 进入原节点；项目仅映射 data-state 与装饰退出保留，不模拟选择或写操作。键盘和减少动效沿用上游处理。Radix Presence 的宿主保留动画由官方子层收回后结束，1.5 秒为绘制异常时的退出上界。标准模式没有这些画布或注册标记。

Popup 与 Card 没有专用 backdrop 参数，因此页面取样只开放独立装饰色场；应用根、所有门户及后来加入的 body 子节点均由 data-glass-skip 排除，**不折射真实业务内容**。引用计数归零后恢复原标记。Select 与主、子菜单由外层玻璃负责融合开合，内层选项容器限制高度并独立滚动，保留键盘定位。子菜单通过 Portal 避免父面板裁切，父触发项遵循官方融入面板的效果。无匹配实体触发器的 Popover、右键菜单和候选输入浮层仍用静态表面或 GlassLayer。

Dialog 的装饰面使用原版 GlassCard 与固定上游 GlassDialog 的公开 tint、blur、optics 参数，整面覆盖标题、正文和操作区；原 Radix 持有焦点、关闭及事件，motion 适配官方居中缩放。AlertDialog、Sheet 保留已有适配路径；日历范围、日期滚轮、Tooltip 和 Sonner 使用静态材质。未引入 UI SDK、上游交互控制器、GlassDateReel 或第二套通知状态。

按钮、输入组、搜索、滑块手柄和选框保留 MFTP/Radix 节点，在其中组合 GlassLayer。Switch 组合原版 drawTrack、透镜物理和 useGlassCanvas，按官方 137:60 比例适配现有高度；只读取原 Radix 的状态、尺寸和按压，不接管开关。Tabs 和单选分段器组合 GlassLens 与常驻 GlassLayer，液态时替换原 Motion 胶囊；线型 Tabs 继续使用原下划线。GlassLens 同样只读取装饰色场，触屏桥接只消除拖动后的兼容鼠标点击。每个 GlassLayer 只读取自己的专用色带。应用入口预先声明 CSS 层顺序，避免 React 19 提升上游样式后让重置层覆盖原组件内边距。

本地适配按组件放在 dialog/、popup/、switch/、lens/ 和 surface/；材质权限、异常边界和取样隔离位于目录上层。官方源码完整保留在 vendor 包内，本地组件不是上游文件。输入、文本域、长徽章、进度和工作台采用静态表面，避免为列表每行创建画布。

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
