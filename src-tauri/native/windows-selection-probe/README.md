# Windows 选区探针

独立的 Windows 桌面诊断工具，用于检查 UI Automation 选区、全局鼠标抬起事件和复制快捷键。输出包含结果、耗时、窗口 PID、坐标和 DPI。选区及剪贴板文本只在进程内与测试文本比较。

在 Windows 11 x64 上从仓库根目录运行。准备一段测试文本 `MFTP selection QA 选区 🐱`。

```powershell
cargo run --release --locked --manifest-path src-tauri/native/windows-selection-probe/Cargo.toml
cargo run --release --locked --manifest-path src-tauri/native/windows-selection-probe/Cargo.toml -- --watch
```

默认模式启动后有 5 秒可切回目标应用并选中文本，适合验证键盘选区和浏览器网页选区。`--watch` 监听左键抬起 30 秒，适合验证拖选、双击和快速切换应用。`uia.selection=fixture-match` 表示成功读到了完整测试文本。

复制实验在隔离的 Windows 会话中使用一次性剪贴板。先用以下命令放入测试值，再切回目标应用并选中文本。探针会发送一次 `Ctrl+C`，实验完成后剪贴板可能保留此次复制的内容。每次运行前重新设置测试值。

```powershell
Set-Clipboard -Value 'MFTP disposable clipboard QA'
cargo run --release --locked --manifest-path src-tauri/native/windows-selection-probe/Cargo.toml -- --copy
```

`clipboard.selection=fixture-match` 表示剪贴板已更新、所有者属于来源进程且内容与测试文本一致。Windows Terminal 中只用可中断的测试 shell，因为空选区时 `Ctrl+C` 可能中断当前命令。
