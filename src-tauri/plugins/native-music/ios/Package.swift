// swift-tools-version:5.3
import PackageDescription

let package = Package(
    name: "tauri-plugin-native-music",
    platforms: [.iOS(.v14)],
    products: [.library(name: "tauri-plugin-native-music", type: .static, targets: ["tauri-plugin-native-music"])],
    dependencies: [.package(name: "Tauri", path: "../.tauri/tauri-api")],
    targets: [.target(name: "tauri-plugin-native-music", dependencies: [.byName(name: "Tauri")], path: "Sources")]
)
