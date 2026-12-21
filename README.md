# mftp

English · [简体中文](README.zh-CN.md)

mftp is a cross-platform SSH terminal, SFTP file manager, and local utility app built with Tauri v2 and Rust. Each platform runs its own native backend.

## Download

Get the macOS disk image, Windows installer, Linux AppImage or DEB package, or Android APK from [GitHub Releases](https://github.com/imehc/mftp/releases/latest). The published Android APK targets ARM64 and requires Android 9 or later. To build for iOS, see the [iOS build guide](docs/ios.md).

On macOS, Gatekeeper may report an unsigned download as damaged. If you trust the source and have moved the app to Applications, you can remove its quarantine attribute.

```bash
xattr -dr com.apple.quarantine /Applications/mftp.app
```

If selection translation loses Accessibility permission after an update or rebuild:

```bash
tccutil reset Accessibility com.imehc.mftp
```

Reopen mftp and re-enable selection translation to grant it again in **System Settings → Privacy & Security → Accessibility**.

## Features

| Feature                        | What you can do                                                                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SSH terminal                   | Manage hosts, keys, and trusted host fingerprints (TOFU), open multiple interactive SSH tabs, and monitor remote systems.                                                                  |
| SFTP file manager              | Browse, preview, upload, download, and move files and folders. Extract archives and resolve transfer conflicts.                                                                            |
| LAN file sharing               | Send and receive files over a local network with browser access, QR codes, shared folders, and device permissions.                                                                         |
| Media and data tools           | Compress images and videos, resize images, validate and format JSON, compute SHA digests, decode JWTs, and encode or decode Base64/URL/Hex.                                                |
| Password vault and to-dos      | Store account credentials encrypted at rest via the OS keychain/keystore, and schedule tasks with categories, priorities, and rich notes that support images.                              |
| Translation and Chinese poetry | Translate text offline (plus desktop selection-translation popup on macOS/Windows), read offline poetry collections, or use your own AI service to translate and revise poems.             |
| Music                          | Search and play Bilibili audio tracks with playlists, favorites, downloads, and lyrics matching.                                                                                           |
| Agent sessions                 | Browse local session history from Claude Code, Codex, OpenCode, and other supported tools on macOS.                                                                                        |
| Local MCP server               | Give trusted local MCP clients read, write, or delete access to to-dos. Clients connect over Streamable HTTP with bearer authentication.                                                   |
| Games                          | Play billiards, Gomoku, Reversi, Go, Chinese chess, chess, or Junqi, or solve a Rubik’s Cube or sliding puzzle. Practice, computer opponents, and room play are available where supported. |

The app also includes an activity log and category-based data import/export (encrypted by default when vault or host entries are selected).

### Platform availability

| Feature                                                 | macOS | Windows | Linux | Android | iOS |
| ------------------------------------------------------- | ----- | ------- | ----- | ------- | --- |
| SSH/SFTP, everyday tools, poetry, and games             | ✓     | ✓       | ✓     | ✓       | ✓   |
| LAN file sharing, local MCP server, and launch at login | ✓     | ✓       | ✓     | —       | —   |
| In-app updates                                          | ✓     | ✓       | ✓     | ✓       | —   |
| rsync integration                                       | ✓     | —       | ✓     | —       | —   |
| Local agent session viewer                              | ✓     | —       | —     | —       | —   |

The [platform capability manifest](config/platform-capabilities.json) defines which modules ship on each platform. Game rooms are separate from LAN file sharing.

## Build from source

Use Node.js 22, the pnpm version pinned in [package.json](package.json), stable Rust, CMake, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your target.

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
pnpm tauri build
```

The Tauri wrapper prepares the pinned native translation engine source before running or building the app. Run `pnpm translation:prepare` before invoking Cargo directly and `pnpm build` to build just the frontend. See the [Android](docs/android.md) and [iOS](docs/ios.md) guides for mobile toolchains, signing, and build commands.

### Platform notes

- macOS 26 and later use native light and dark Finder and Dock icons. Older macOS versions use a static ICNS. Building a macOS installer requires Xcode 26 or later. The packaging step compiles the two source icons in `public/` before signing.
- Windows MSI and NSIS packages use a static ICO. Linux also uses a static system icon. The in-app icon follows the app’s theme.
- Android uses the system trust store and certificate revocation checks. Cleartext traffic is limited to upstream CRL hosts and loopback. When upgrading `rustls-platform-verifier`, update the version and SHA-256 in `scripts/android-network-security.mjs` and regenerate the policy with `pnpm android:network-security`. Standard builds use the checked-in policy, and Gradle selects the Android artifact that matches Cargo’s resolved version.

## Codebase

mftp uses Tauri v2, Rust, ssh2/libssh2, and SQLite for its native backend. The frontend uses React 19 with React Compiler, TypeScript, Vite, TanStack Router and Query, Zustand, shadcn/ui, Tailwind CSS v4, and Lingui.

- [`src/routes/`](src/routes/) defines routes and guards. [`src/features/`](src/features/) contains feature code. Shared UI and utilities live in [`src/components/`](src/components/) and [`src/lib/`](src/lib/).
- [`src-tauri/src/`](src-tauri/src/) contains command registration, native modules, platform adapters, and database migrations. Specta generates [`src/bindings.ts`](src/bindings.ts) from the Rust IPC contract.
- [`scripts/`](scripts/) contains build and maintenance commands. [`docs/`](docs/) contains platform setup guides.
- UI conventions live in [DESIGN.md](DESIGN.md), and page designs are in [Figma](https://www.figma.com/design/X942gubNPyiCdORV2roVR4?node-id=3-2).

## License

[MIT](LICENSE)
