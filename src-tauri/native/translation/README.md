# 应用内离线翻译引擎

此 crate 将固定版本的 llama.cpp/STQ 实现通过同步 C ABI 链接进 Rust 应用。最终用户仅需在模型管理界面主动下载权重，无需安装外部推理程序。

## 真机性能与设计取舍

三端原方案均使用纯 CPU 推理，生成和输入处理各用 4 个线程（`4/4`），移动端未启用硬件点积。下表对比同一篇英译中长文在各方案下的总耗时。

| 平台 | 原方案 | 中间方案 | 当前方案 |
| --- | --- | --- | --- |
| macOS（Apple Silicon） | CPU `4/4` · 2.81 秒 | CPU `8/8` · 2.28 秒 | Metal · 1.51 秒 |
| iOS | CPU `4/4` · 23.34 秒 | 硬件点积 `4/4` · 12.70 秒 | 硬件点积 `4/6` · 11.23 秒 |
| Android | CPU `4/4` · 42.88 秒 | 硬件点积 `4/4` · 27.95 秒 | 硬件点积 `4/6` · 22.74 秒 |

**原方案 → 当前方案**（秒）。降幅按同一设备的原始毫秒数据计算。仅测量 HY-MT2 1.8B 加载后的原生推理，不含模型加载、IPC 和界面渲染。

| 平台 | 英译中样本 | 首字延迟 | 首字降幅 | 总耗时 | 总耗时降幅 |
| --- | --- | ---: | ---: | ---: | ---: |
| macOS | 段落 | 0.36 → 0.14 | 60.5% | 1.66 → 1.19 | 28.3% |
| macOS | 长文 | 1.50 → 0.53 | 64.9% | 2.81 → 1.51 | 46.3% |
| iOS | 段落 | 2.50 → 0.95 | 62.0% | 5.19 → 2.52 | 51.5% |
| iOS | 长文 | 11.44 → 4.13 | 63.9% | 23.34 → 11.23 | 51.9% |
| Android | 段落 | 3.66 → 1.42 | 61.3% | 10.31 → 5.89 | 42.9% |
| Android | 长文 | 15.95 → 7.35 | 53.9% | 42.88 → 22.74 | 47.0% |

- **macOS** 的 `Q4_K_M` 模型支持 Metal，长文输入吞吐提升至原来的 2.9 倍，峰值 RSS 降低 40%。缓存命中时重载仅需约 130 毫秒，因此保留按需加载和空闲 3 分钟释放。
- **移动端** 的 STQ 模型缺少 GPU 算子，换用 Q4 会使权重从约 461 MB 增至 1.13 GB。保留 STQ，运行时按硬件能力启用 CPU 点积加速。
- **移动端** 只将输入处理线程增至 6 个（`4/6`）。iOS 用 `6/6` 时长文更快，但首轮短句曾耗时 1.85 秒，`4/6` 下 12 次短句均在 0.65～0.72 秒内完成。Android 将输入线程增至 8 个后，输入吞吐反而下降。

## 开发构建

需要项目原有 Rust/Tauri 平台工具链、C/C++ 编译器和 CMake 3.22+。Android 使用 Android NDK；iOS 使用 Xcode。CMake 不在 PATH 时，通过 `CMAKE` 指定其可执行文件。Android 交叉构建同时正确设置 `ANDROID_NDK_HOME` 及目标 Rust linker/CC/CXX/AR/RANLIB。

macOS 最低部署版本为 10.15，与引擎的 C++ `std::filesystem` 依赖一致。Tauri 构建会设置部署目标；直接调用 Cargo 时使用相同的最低版本。

以下命令从仓库根目录执行。首次构建前准备原生源码：

```sh
pnpm translation:prepare
```

该命令下载并校验 `engine.json` 指定的源码归档、应用 `legacy-stq.patch`，保存到 `src-tauri/target/translation-source/llama.cpp`。Tauri dev/build 包装脚本及 CI 会执行准备步骤；直接调用 Cargo 时须先自行准备。可用 `MFTP_TRANSLATION_SOURCE_ARCHIVE` 指定同版本本地源码归档，仍会校验 SHA-256。准备过程不会下载模型权重。

原生编译默认禁用 Vulkan/CUDA/BLAS/OpenMP/KleidiAI 等可选后端；仅对 Apple Silicon macOS（`aarch64-apple-darwin`）启用 `GGML_METAL` 与内嵌 shader 源码（`GGML_METAL_EMBED_LIBRARY`），其余平台（Intel macOS、Windows、Linux、iOS、Android）保持纯 CPU 编译且不链接 Metal。`STQ` 模型始终强制走 CPU 路径；Apple Silicon macOS 上启用 Metal offload 时若模型加载或上下文初始化失败会自动回退 CPU。

CPU 指令集按目标选择（见 `build.rs`）。

- Apple Silicon macOS 与 iOS arm64 模拟器使用 `armv8.2-a+dotprod+fp16`。Intel macOS 使用 AVX/F16C，Windows/Linux x86_64 使用 AVX2/FMA/F16C/BMI2。
- iOS arm64 真机与 Android arm64-v8a 保持 `armv8-a` 基线，仅 `arm_dotprod_kernels.c` 使用 `armv8.2-a+dotprod`。iOS 通过 `sysctlbyname("hw.optional.arm.FEAT_DotProd")` 检测，Android 通过 `getauxval(AT_HWCAP) & HWCAP_ASIMDDP` 检测。支持时启用 `STQ1_0`、`Q6_K`、`Q4_K`、`Q8_0` 的硬件点积，检测失败或不支持时沿用 NEON 实现。
- iOS 生成线程上限为 4，启用硬件点积时输入处理线程上限为 6，其余情况为 4。实际线程数受可用核心数限制。

每个请求均在 blocking worker 内执行。模型与上下文在请求间保留（KV 缓存每次清空），由应用在空闲 3 分钟、切换模型、删除模型、重置数据或退出时调用 `release` 释放。

## 兼容边界

- `ModelFormat` 区分标准 GGUF、Hy-MT2 STQ（文件类型 41、张量类型 42）和 Hy-MT3 STQ（43、44）。应用只对通过目录 SHA-256 校验的权重启用相应映射，加载时核对架构和文件类型。原文件与全局枚举保持不变。
- 固定引擎的聊天模板启发式会误判两代 HY-MT 模板。桥接层对官方模板的单用户生成分支进行适配，保留 user/assistant 顺序和一个 BOS。
- 模型目录、提示词和采样参数由 `src-tauri/src/modules/translation/catalog.rs` 管理。新增模型需适配并验证 profile、模板、量化内核与许可。
- 输入超过 token 预算、生成超过输出上限、取消、引擎失败分别返回错误；部分结果不能当作完整译文。

## 测试

```sh
cargo test --manifest-path src-tauri/native/translation/Cargo.toml
cargo fmt --manifest-path src-tauri/native/translation/Cargo.toml --check
```

真实模型用例默认忽略。主机比较用例每次传入一份已按目录 SHA-256 校验的隔离模型。

```sh
MFTP_TEST_TRANSLATION_MODEL=/absolute/test-model.gguf MFTP_TEST_FORMAT=q4 \
  cargo test --manifest-path src-tauri/native/translation/Cargo.toml \
  --release phase3_compare -- --ignored --nocapture
```

`MFTP_TEST_FORMAT` 可选 `q4`、`mt2stq`、`mt3stq`。默认使用 CPU。Apple Silicon macOS 测试 Q4 Metal 时另设 `MFTP_TEST_METAL=1`。基准会输出内置样本译文、加载和生成耗时、吞吐与峰值 RSS。固定样本出现原文照抄或日译中残留假名时，用例会在记录完所有样本后报告失败。

源码许可见 `LLAMA-LICENSE`；应用只附带引擎许可，模型权重不进入安装包。
