# 液态玻璃依赖

使用 [Liquid Glass UI 固定提交](https://github.com/bilalgursen/liquid-glass/tree/64e81488d06060c6e5d3a4625a25d8fcf31afc0b) 的 `GlassLayer` 与 `GlassSurfaceProvider`。本地包 `@mftp/liquid-glass` 只声明 React 19 对等依赖。业务入口通过 `MaterialLayer` 按需加载 `LiquidSurface`，划词窗口使用静态材质。宿主尺寸、语义、事件、焦点由原控件持有。

`backdrop` 限制折射与反射的根元素，`except` 只允许专用背景及色带。该子树不接收外部内容。保留装饰层的静态底色，只有官方引擎报告就绪后才由画布接管。应用不读取画布。标准模式卸载所有装饰层，官方共享引擎在首次使用后按页面生命周期复用。

## 归档与许可

[官方源码归档](https://api.github.com/repos/bilalgursen/liquid-glass/tarball/64e81488d06060c6e5d3a4625a25d8fcf31afc0b) 的 SHA-256 为 `6af232cce23af07ed73a7b36c6a11da3413c06b83a43e98fad01c7c206a64d84`。`vendor/liquid-glass-64e81488.tgz` 包含本地包描述、原版 MIT 许可及下列未修改的文件。正式产物另含 [MIT 许可及内部引用声明](../../../public/liquid-glass-LICENSE.txt)。

| 上游文件            | SHA-256                                                            |
| ------------------- | ------------------------------------------------------------------ |
| `glass-layer.tsx`   | `6f82ac8790566b2a9f18a6748c185de0279bac47b2a51a5921bfa468b74bfd4f` |
| `glass-surface.tsx` | `42f5d19f47fca7072c5a8fb3f1ae89a888f51178609a18ca018256538b058ae6` |
| `engine.ts`         | `ae9654fe90a934a04585d55bc163e12a79a29ff71e3d38babd2f16fef228c1a2` |
| `dom-snapshot.ts`   | `06d3fde2cf1e9450a0f80a1a8953b4a59b6e09b92e3d244d2d5ac90748d15292` |
| `glass-adapt.ts`    | `568180d16ff7cb20806bc43903e2e930cfe49b3b69d4f7fe0e17ab422bb538b6` |

在仓库根目录运行 `python3 scripts/package-liquid-glass.py <下载的归档路径>` 可重新生成依赖和许可。日常构建由 pnpm 使用仓库内的包和锁文件。升级时先核对上游 skill、依赖闭包、许可、取样及上下文丢失行为，同步更新脚本、文件校验、包版本和锁文件，重新检查懒加载与布局回归。
