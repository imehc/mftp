# 液态玻璃依赖与适配边界

本文件只记录来源、视觉原语接入与生命周期；作用域、密度、间距、形态、颜色、交互和验收统一见 [DESIGN.md 的液态规范](../../../DESIGN.md#液态玻璃材质规范)。本地适配尺寸不代表上游原生变体，不在此重复尺寸表或记录具体使用页面。

## 固定来源

- 使用第三方 [Liquid Glass UI 固定提交](https://github.com/bilalgursen/liquid-glass/tree/64e81488d06060c6e5d3a4625a25d8fcf31afc0b)，不称为 Apple 官方组件。`vendor/liquid-glass-64e81488.tgz` 提供本地包 `@mftp/liquid-glass`，仅声明 React 19 对等依赖，日常构建使用仓库归档及锁文件。
- 上游源码、Shader、光学与物理原样保留，只经公开 props、className 和 CSS 变量组合。`dialog/`、`popup/`、`surface/`、`lens/`、`switch/` 是本地桥接，不是上游文件；不跨包导出边界导入或预热 engine，不另写替代引擎。
- [项目 skill](../../../.agents/skills/liquid-glass/SKILL.md) 的来源与 ref 由 `skills-lock.json` 锁定，`pnpm skills:sync` 按锁恢复。skill 的组件调用用于参考，本项目沿用原控件语义及共享桥接；新增原语先确认现有组合缺口。

## 语义与原语映射

MFTP/Radix 继续持有实际节点、ref、状态、表单、焦点和键盘；视觉层按需加载，不重挂业务树、不模拟写操作，不引入 UI SDK 或第二套控制器/通知状态。

| 宿主/用途                                         | 固定上游原语与桥接边界                                                                                                                                                                                          |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 按钮、输入组、搜索、选框、滑块手柄                | `GlassLayer` / `GlassSurfaceProvider`；普通按钮和字段参照原版默认 hybrid，主动作 tinted。输入沿用 `GlassInput` 的 tint .74、blur 3.5、原 OPTICS 与 `swell=false`，装饰 portal 到真实 InputGroup，保留输入事件。 |
| 单选轨道与页签                                    | 常驻 `GlassLayer` + `GlassLens`，替换材质选中装饰，线型页签保留原路径；ActionGroup 由外壳绘制一层，内项无独立玻璃。                                                                                             |
| Switch                                            | 原版 `drawTrack`、透镜物理及 `useGlassCanvas`；读取 Radix 状态和手势位置，沿用拖动阈值、速度窗口及落点规则，经原节点仅提交一次。触屏桥接只消除拖动后的兼容鼠标点击。                                            |
| Select、菜单、有实际 Trigger 的 Popover           | `GlassPopupAnchor`、`GlassPopupSurface`、`useGlassPopup` portal 到原节点；本地只映射 Radix 状态与装饰退出保留。子菜单 Portal 避免父级裁切，滚动限于内部选项区。                                                 |
| Dialog、AlertDialog、浮动 Sheet、无实体锚点的浮层 | 原版 `GlassCard`；对话框使用固定 `GlassDialog` 的公开 tint/blur/optics，Motion 仅桥接居中入场或抽屉滑轨，`followGlass` 跟随位移并在停稳后休眠。                                                                 |
| 其他内容与浮层                                    | 右键菜单沿用 `GlassLayer`；独立普通输入、文本域、长标签、进度、工作台、日历日期格、日期滚轮、Tooltip 和通知采用静态表面，专用变体按现有协议接入。                                                               |

显式 `Slider materialVariant="glass"` 只将原版 GlassLayer 组合到现有 Radix 手柄，保留连续调值和无障碍语义，不接入上游 RangeSlider 的 UI SDK 控制器。各原语保留自身 hover、聚焦及展开反馈，不统一叠加缩放。应用预先声明 CSS 层顺序，并将原版首帧类名纳入 Tailwind 扫描，避免 React 样式提升改变布局。

## 作用域与取样隔离

- `LiquidPageScope` 声明接入资格，共享 Portal 在实际内容节点延续资格，不传递主栏密度。新增尺寸/交互修正同时受桌面、液态、显式归属约束；开关接口默认关闭。`MaterialInput desktopOnly` 保留原生字段节点；Portal 安全区仅消费外壳发布的系统变量。
- `backdrop` 限制可取样根，`except` 只开放专用背景与装饰色带。Popup/Card 无专用 backdrop 参数时，共享隔离器以 `data-glass-skip` 排除应用根、门户及后来新增的 body 子节点；引用计数归零恢复原标记。**不折射真实业务内容，不读取画布。**
- `GlassLens`、按钮和输入组只采样隔离装饰背景；control 变体使用专用中性色带。同级控件复用相同来源，清透表面可显式 `materialBackdrop="scene"`，不叠不透明 popover 底板；背景交接不做颜色过渡。selection/search 的 `--glass-tint` 显式跟随明暗，避免读入旧状态过渡色。
- Select 的 `--material-popup-anchor-width` 来自触发器布局宽度，不将包含光学缩放的 Radix 边界反馈给 min-width；退出时清理观察器和变量。原 Popup 控制融合与退出，Radix Presence 在官方子层收回后结束，绘制异常保留 1.5 秒退出上界。

## 绘制就绪与生命周期

`preload.ts` 提供导航意图/lazy 共享请求，`first-paint.ts` 识别真实宿主与就绪，`paint-fallback.ts` 传递静态降级。`MaterialPaintBoundary` 协调区域/代次，`MaterialPortalBoundary` 和 `MaterialEntrance` 协调最终位置与入场，不修改上游渲染。功能包装只声明区域和代次，共享层不依赖业务选择器。

| 原语                    | 实际就绪依据                                                            |
| ----------------------- | ----------------------------------------------------------------------- |
| GlassLayer、Popup、Card | 原版 `data-glass-ready`；本地宿主在 lazy 前先声明 `data-material-paint` |
| Switch                  | 官方 draw 返回并完成同帧 present 后的下一帧                             |
| 静止 GlassLens          | 初始化完成且对应轨道实际存在，不等待静止时不会产生的绘制                |

准备仅等待实际可见宿主，保留可测量尺寸并暂停隐藏内容交互。隐藏预览不参与失败计时；异步、恢复可见及屏幕外控件独立准备。Portal 在最终位置等待面板与可见子控件，再播放原入场，不从屏幕外起点误判为无可见控件。

准备失败、超过 **4 秒**、绘制能力缺失或已显示装饰丢失就绪信号，当前代次卸载装饰并保持可操作静态表面，迟到模块不接管。材质/布局切换隔离代次，业务字段、草稿、选区、输入法与焦点保留；退出时清理 Portal、观察器、帧回调、计时器及临时标记。标准模式卸载装饰；固定包的共享引擎首次使用后按文档生命周期复用，不跨包强制销毁。静态辅助 WebView 不执行液态准备流程。

遮罩与宿主退出分别由共享协议持有，保留原版 200ms 入场/150ms 退场；面板完整退出后卸载，避免蒙层结束后闪回。减少动效沿用原语及共享 Motion，故障由共享异常边界处理，不在使用处自行定时显隐或实现第二套 WebGL 降级。

## 归档、许可与升级

[官方源码归档](https://api.github.com/repos/bilalgursen/liquid-glass/tarball/64e81488d06060c6e5d3a4625a25d8fcf31afc0b) SHA-256：`6af232cce23af07ed73a7b36c6a11da3413c06b83a43e98fad01c7c206a64d84`。本地包包含包描述、原版 MIT 许可及以下未修改文件；正式产物包含 [MIT 许可及内部引用声明](../../../public/liquid-glass-LICENSE.txt)。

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

重建使用 `python3 scripts/package-liquid-glass.py <下载的归档路径>`。升级依次核对固定 skill/ref、公开导出、依赖闭包、许可及文件哈希，同步脚本、归档、包版本和锁文件；验证取样隔离、上下文丢失/降级、首帧、退出清理及 [液态验收矩阵](../../../DESIGN.md#液态验收矩阵)。升级验证与既有验收分开记录。
