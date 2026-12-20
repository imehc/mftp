import AVFoundation
import UIKit
import MediaPlayer
import Tauri

private struct Track: Decodable {
    let title: String
    let creator: String
    let artworkUrl: String
    let durationSeconds: Double
}

private struct Stream: Decodable {
    let url: String
    let backups: [String]
    let localPath: String?
}

private struct Load: Decodable {
    let generation: UInt32
    let track: Track
    let stream: Stream
    let position: Double
    let volume: Float
    let playing: Bool
    let events: Channel
}

private struct Control: Decodable {
    struct Action: Decodable { let type: String; let value: Double? }
    let action: Action
}

private struct Capabilities: Decodable {
    let canPrevious: Bool
    let canNext: Bool
    let queueIndex: UInt32
    let queueCount: UInt32
}

/// The retained AVPlayer and Rust channel outlive the WebView's JS execution.
final class NativeMusicPlugin: Plugin {
    private let player = AVPlayer()
    private var events: Channel?
    private var generation: UInt32 = 0
    private var revision: UInt32 = 0
    private var track: Track?
    private var urls: [String] = []
    private var localPath: String? = nil
    private var mirror = 0
    private var expectedPlaying = false
    private var interruptedWhilePlaying = false
    private var observations: [NSKeyValueObservation] = []
    private var notifications: [NSObjectProtocol] = []
    private var remotes: [(MPRemoteCommand, Any)] = []
    private var timer: Any?
    private var transitionTask: UIBackgroundTaskIdentifier = .invalid
    private var artwork: MPMediaItemArtwork?
    private var artworkTask: URLSessionDataTask?
    private var canPrevious = true
    private var canNext = true
    private var queueIndex: UInt32 = 0
    private var queueCount: UInt32 = 0

    private func activateAudioSession() throws {
        try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        try AVAudioSession.sharedInstance().setActive(true)
    }

    @objc public func load(_ invoke: Invoke) throws {
        let args = try invoke.parseArgs(Load.self)
        DispatchQueue.main.async { [self] in
            do {
                try activateAudioSession()
                installControls()
                generation = args.generation
                events = args.events
                track = args.track
                localPath = args.stream.localPath
                urls = Array(([args.stream.url] + args.stream.backups).filter { !$0.isEmpty }.prefix(5))
                mirror = 0
                player.volume = args.volume
                expectedPlaying = args.playing
                interruptedWhilePlaying = false
                open(position: args.position)
                invoke.resolve()
            } catch { invoke.reject("Music audio session unavailable") }
        }
    }

    private func safeLocalUrl(_ rawPath: String) -> URL? {
        let candidate = URL(fileURLWithPath: rawPath).resolvingSymlinksInPath().standardizedFileURL
        guard let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .resolvingSymlinksInPath().standardizedFileURL else { return nil }
        let prefix = support.path.hasSuffix("/") ? support.path : support.path + "/"
        guard candidate.path.hasPrefix(prefix),
              candidate.path.contains("/music/"),
              FileManager.default.fileExists(atPath: candidate.path) else { return nil }
        return candidate
    }

    private func open(position: Double) {
        revision &+= 1
        let attempt = revision
        observations.removeAll()
        notifications.forEach { NotificationCenter.default.removeObserver($0) }
        notifications.removeAll()
        player.pause()
        let asset: AVURLAsset
        if let rawPath = localPath, !rawPath.isEmpty {
            guard let fileUrl = safeLocalUrl(rawPath) else { emit("error"); return }
            asset = AVURLAsset(url: fileUrl)
        } else {
            guard mirror < urls.count, let url = URL(string: urls[mirror]), url.scheme == "https" else { emit("error"); return }
            // AVFoundation performs bounded byte-range streaming and keeps the audio
            // asset independent of the WebView; no video item or video layer is used.
            asset = AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": [
                "Referer": "https://www.bilibili.com/",
                "User-Agent": "Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36"
            ]])
        }
        let item = AVPlayerItem(asset: asset)
        observations.append(item.observe(\.status, options: [.new]) { [weak self] item, _ in
            DispatchQueue.main.async {
                guard let self = self, self.revision == attempt else { return }
                if item.status == .readyToPlay {
                    if position <= 0.01 {
                        if self.expectedPlaying { self.player.play() }
                        self.endTransition()
                        self.emitState()
                    } else {
                        self.player.seek(to: CMTime(seconds: max(0, position), preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
                            DispatchQueue.main.async {
                                guard let self = self, self.revision == attempt else { return }
                                if self.expectedPlaying { self.player.play() }
                                self.endTransition()
                                self.emitState()
                            }
                        }
                    }
                } else if item.status == .failed {
                    if self.mirror + 1 < self.urls.count { self.mirror += 1; self.open(position: position) }
                    else { self.emit("error") }
                }
            }
        })
        let center = NotificationCenter.default
        notifications.append(center.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
            guard let self = self, self.revision == attempt else { return }
            self.beginTransition()
            self.emit("ended")
        })
        notifications.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let self = self, let value = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: value) else { return }
            switch type {
            case .began:
                self.interruptedWhilePlaying = self.expectedPlaying || self.player.rate > 0
                self.expectedPlaying = false
                self.player.pause()
                self.action("pause")
            case .ended:
                let shouldResume = self.interruptedWhilePlaying
                self.interruptedWhilePlaying = false
                guard shouldResume,
                      let rawOptions = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt,
                      AVAudioSession.InterruptionOptions(rawValue: rawOptions).contains(.shouldResume) else { return }
                try? self.activateAudioSession()
                self.expectedPlaying = true
                self.action("play")
            @unknown default:
                break
            }
        })
        notifications.append(center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self else { return }
            try? self.activateAudioSession()
            self.updateNowPlaying()
        })
        notifications.append(center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
            guard let self = self, let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                  reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue else { return }
            self.interruptedWhilePlaying = false
            self.expectedPlaying = false
            self.player.pause()
            self.action("pause")
        })
        player.replaceCurrentItem(with: item)
        loadArtwork(attempt: attempt)
        updateNowPlaying()
    }

    private func loadArtwork(attempt: UInt32) {
        artworkTask?.cancel()
        artworkTask = nil
        artwork = nil
        guard let raw = track?.artworkUrl, !raw.isEmpty,
              let url = URL(string: raw), url.scheme == "https" else { return }
        var request = URLRequest(url: url, timeoutInterval: 8)
        request.setValue("https://www.bilibili.com/", forHTTPHeaderField: "Referer")
        request.setValue("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36", forHTTPHeaderField: "User-Agent")
        let task = URLSession.shared.dataTask(with: request) { [weak self] data, response, _ in
            guard let data = data,
                  let http = response as? HTTPURLResponse,
                  (200...299).contains(http.statusCode),
                  let image = UIImage(data: data) else { return }
            let itemArtwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
            DispatchQueue.main.async {
                guard let self = self, self.revision == attempt else { return }
                self.artwork = itemArtwork
                self.updateNowPlaying()
            }
        }
        artworkTask = task
        task.resume()
    }

    @objc public func control(_ invoke: Invoke) throws {
        let args = try invoke.parseArgs(Control.self)
        DispatchQueue.main.async { [self] in
            switch args.action.type {
            case "play":
                interruptedWhilePlaying = false
                try? activateAudioSession()
                expectedPlaying = true
                player.play()
            case "pause":
                interruptedWhilePlaying = false
                expectedPlaying = false
                player.pause()
            case "stop", "clear": stop()
            case "seek": player.seek(to: CMTime(seconds: max(0, args.action.value ?? 0), preferredTimescale: 600))
            case "volume": player.volume = Float(min(1, max(0, args.action.value ?? 1)))
            default: break
            }
            emitState()
            invoke.resolve()
        }
    }

    private func beginTransition() {
        guard transitionTask == .invalid else { return }
        transitionTask = UIApplication.shared.beginBackgroundTask(withName: "Music next song") { [weak self] in
            self?.endTransition()
        }
    }

    private func endTransition() {
        guard transitionTask != .invalid else { return }
        let task = transitionTask
        transitionTask = .invalid
        UIApplication.shared.endBackgroundTask(task)
    }

    private func action(_ type: String, value: Double? = nil) {
        if type == "next" || type == "previous" { beginTransition() }
        var action: [String: Any] = ["type": type]
        if let value = value { action["value"] = value }
        let data: [String: Any] = ["generation": generation, "event": "action", "action": action]
        events?.send(data.mapValues { Optional($0) })
    }

    @objc public func capabilities(_ invoke: Invoke) throws {
        let args = try invoke.parseArgs(Capabilities.self)
        DispatchQueue.main.async { [self] in
            canPrevious = args.canPrevious
            canNext = args.canNext
            queueIndex = args.queueIndex
            queueCount = args.queueCount
            applyCommandCapabilities()
            updateNowPlaying()
            invoke.resolve()
        }
    }

    private func applyCommandCapabilities() {
        let center = MPRemoteCommandCenter.shared()
        center.skipBackwardCommand.isEnabled = false
        center.skipForwardCommand.isEnabled = false
        center.previousTrackCommand.isEnabled = canPrevious
        center.nextTrackCommand.isEnabled = canNext
    }

    private func installControls() {
        guard remotes.isEmpty else {
            applyCommandCapabilities()
            return
        }
        let center = MPRemoteCommandCenter.shared()
        center.skipBackwardCommand.isEnabled = false
        center.skipForwardCommand.isEnabled = false
        for (command, type) in [(center.playCommand, "play"), (center.pauseCommand, "pause"),
                                (center.nextTrackCommand, "next"), (center.previousTrackCommand, "previous"),
                                (center.stopCommand, "stop")] {
            command.isEnabled = true
            let target = command.addTarget { [weak self] _ in
                DispatchQueue.main.async { self?.action(type) }
                return .success
            }
            remotes.append((command, target))
        }
        applyCommandCapabilities()
        let seek = center.changePlaybackPositionCommand
        seek.isEnabled = true
        let target = seek.addTarget { [weak self] event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            DispatchQueue.main.async { self?.action("seek", value: event.positionTime) }
            return .success
        }
        remotes.append((seek, target))
        timer = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] _ in self?.emitState() }
    }

    private func emitState() {
        guard player.currentItem?.status == .readyToPlay else { return }
        if player.rate == 0 && expectedPlaying && player.timeControlStatus == .waitingToPlayAtSpecifiedRate {
            updateNowPlaying()
            return
        }
        emit(player.rate > 0 ? "playing" : "paused")
        updateNowPlaying()
    }

    private func emit(_ event: String) {
        if event == "error" { endTransition() }
        let raw = player.currentTime().seconds
        let duration = player.currentItem?.duration.seconds ?? 0
        let data: [String: Any] = ["generation": generation, "event": event,
            "position": raw.isFinite ? max(0, raw) : 0,
            "duration": duration.isFinite && duration > 0 ? duration : track?.durationSeconds ?? 0]
        events?.send(data.mapValues { Optional($0) })
    }

    private func updateNowPlaying() {
        guard let track = track else { return }
        let position = player.currentTime().seconds
        let duration = player.currentItem?.duration.seconds ?? 0
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: track.title,
            MPMediaItemPropertyArtist: track.creator,
            MPMediaItemPropertyPlaybackDuration: duration.isFinite && duration > 0 ? duration : track.durationSeconds,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position.isFinite ? max(0, position) : 0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
            MPNowPlayingInfoPropertyPlaybackRate: player.rate
        ]
        if queueCount > 0 {
            info[MPNowPlayingInfoPropertyPlaybackQueueCount] = Int(queueCount)
            info[MPNowPlayingInfoPropertyPlaybackQueueIndex] = Int(queueIndex)
        }
        if let artwork = artwork {
            info[MPMediaItemPropertyArtwork] = artwork
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func stop() {
        revision &+= 1
        artworkTask?.cancel()
        artworkTask = nil
        artwork = nil
        expectedPlaying = false
        interruptedWhilePlaying = false
        endTransition()
        observations.removeAll()
        notifications.forEach { NotificationCenter.default.removeObserver($0) }
        notifications.removeAll()
        player.pause()
        player.replaceCurrentItem(with: nil)
        urls.removeAll()
        localPath = nil
        track = nil
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }

    @objc public func shutdown(_ invoke: Invoke) {
        DispatchQueue.main.async { [self] in
            stop()
            endTransition()
            if let timer = timer { player.removeTimeObserver(timer); self.timer = nil }
            remotes.forEach { $0.0.removeTarget($0.1) }
            remotes.removeAll()
            events = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            invoke.resolve()
        }
    }
}

@_cdecl("init_plugin_native_music")
func initPluginNativeMusic() -> Plugin { NativeMusicPlugin() }
