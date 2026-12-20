package com.imehc.music

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Binder
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DataSourceBitmapLoader
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.CacheBitmapLoader
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import app.tauri.plugin.Channel
import app.tauri.plugin.JSObject
import com.google.common.util.concurrent.MoreExecutors
import java.io.File
import java.util.concurrent.Executors

@androidx.media3.common.util.UnstableApi
class MusicPlaybackService : MediaSessionService() {
    inner class LocalBinder : Binder() { val service get() = this@MusicPlaybackService }
    private val binder = LocalBinder()
    private var player: ExoPlayer? = null
    private var session: MediaSession? = null
    private var events: Channel? = null
    private var generation = 0L
    private var revision = 0L
    private var playbackListener: Player.Listener? = null
    private var mirrors: List<String> = emptyList()
    private var mirror = 0
    private var title = ""
    private var creator = ""
    private var artworkUrl = ""
    private var expectedDuration = 0.0
    private var canPrevious = true
    private var canNext = true
    private val main = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() { emitState(); main.postDelayed(this, 500) }
    }

    override fun onBind(intent: Intent?): IBinder? =
        if (intent?.action == null) binder else super.onBind(intent)

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

    private fun action(type: String, value: Double? = null) {
        val payload = JSObject().put("type", type)
        if (value != null) payload.put("value", value)
        events?.send(JSObject().put("event", "action").put("generation", generation)
            .put("action", payload))
    }

    private fun launchPendingIntent(): PendingIntent? {
        val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return null
        launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(
            this,
            0,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun preparePlayer() {
        if (player != null) return
        val http = DefaultHttpDataSource.Factory()
            .setUserAgent("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36")
            .setDefaultRequestProperties(mapOf("Referer" to "https://www.bilibili.com/"))
            .setConnectTimeoutMs(6000).setReadTimeoutMs(12000)
        val dataSource = DefaultDataSource.Factory(this, http)
        val native = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSource)).build()
        native.setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
        native.setHandleAudioBecomingNoisy(true)
        native.setWakeMode(C.WAKE_MODE_NETWORK)
        player = native
        val forwarding = object : ForwardingPlayer(native) {
            override fun getAvailableCommands(): Player.Commands {
                val builder = super.getAvailableCommands().buildUpon()
                    .add(Player.COMMAND_PLAY_PAUSE)
                    .add(Player.COMMAND_STOP)
                    .add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                if (canNext) {
                    builder.add(Player.COMMAND_SEEK_TO_NEXT).add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                } else {
                    builder.remove(Player.COMMAND_SEEK_TO_NEXT).remove(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                }
                if (canPrevious) {
                    builder.add(Player.COMMAND_SEEK_TO_PREVIOUS).add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                } else {
                    builder.remove(Player.COMMAND_SEEK_TO_PREVIOUS).remove(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                }
                return builder.build()
            }
            override fun isCommandAvailable(command: Int): Boolean = availableCommands.contains(command)
            override fun hasNextMediaItem(): Boolean = canNext
            override fun hasPreviousMediaItem(): Boolean = canPrevious
            override fun seekToNext() { action("next") }
            override fun seekToNextMediaItem() { action("next") }
            override fun seekToPrevious() { action("previous") }
            override fun seekToPreviousMediaItem() { action("previous") }
            override fun seekTo(positionMs: Long) {
                super.seekTo(positionMs)
                action("seek", positionMs.coerceAtLeast(0L) / 1000.0)
            }
            override fun play() { action("play") }
            override fun pause() { action("pause") }
            override fun stop() { action("stop") }
        }
        val bitmapLoader = CacheBitmapLoader(
            DataSourceBitmapLoader(
                MoreExecutors.listeningDecorator(Executors.newSingleThreadExecutor()),
                dataSource,
            ),
        )
        val sessionBuilder = MediaSession.Builder(this, forwarding)
            .setBitmapLoader(bitmapLoader)
        launchPendingIntent()?.let { sessionBuilder.setSessionActivity(it) }
        val built = sessionBuilder.build()
        session = built
        // Register with MediaSessionService so mediaPlayback foreground service and notification stay active in background.
        addSession(built)
        main.post(ticker)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val native = player
        if (native == null || !native.playWhenReady || native.playbackState == Player.STATE_IDLE || native.playbackState == Player.STATE_ENDED) {
            stopSelf()
        }
    }

    fun setCapabilities(args: CapabilitiesArgs) {
        canPrevious = args.canPrevious
        canNext = args.canNext
    }

    private fun safeLocalUri(rawPath: String?): String? {
        if (rawPath.isNullOrBlank()) return null
        val file = try { File(rawPath).canonicalFile } catch (_: Exception) { return null }
        // Tauri app_data_dir on Android resolves to Context.dataDir (one level above filesDir).
        val allowedRoots = listOfNotNull(applicationInfo?.dataDir?.let { File(it) }, filesDir)
            .mapNotNull { root ->
                try { File(root, "music").canonicalPath + File.separator } catch (_: Exception) { null }
            }
        if (allowedRoots.none { file.path.startsWith(it) } || !file.isFile || file.length() <= 0L) return null
        return Uri.fromFile(file).toString()
    }

    fun load(args: LoadArgs) {
        preparePlayer()
        generation = args.generation
        events = args.events
        val localUri = safeLocalUri(args.stream.localPath)
        mirrors = if (!args.stream.localPath.isNullOrBlank()) {
            if (localUri != null) listOf(localUri) else emptyList()
        } else {
            (listOf(args.stream.url) + args.stream.backups).filter { it.isNotBlank() }.take(5)
        }
        mirror = 0
        title = args.track.title
        creator = args.track.creator
        artworkUrl = args.track.artworkUrl
        expectedDuration = args.track.durationSeconds
        player?.volume = args.volume
        player?.playWhenReady = args.playing
        if (mirrors.isEmpty()) {
            emit("error")
            return
        }
        open((args.position * 1000).toLong())
    }

    private fun open(position: Long) {
        val native = player ?: return
        playbackListener?.let { native.removeListener(it) }
        val attempt = ++revision
        val loadedGeneration = generation
        val listener = object : Player.Listener {
            private fun current() = revision == attempt && generation == loadedGeneration
            override fun onPlaybackStateChanged(state: Int) {
                if (!current()) return
                if (state == Player.STATE_ENDED) emit("ended") else emitState()
            }
            override fun onIsPlayingChanged(isPlaying: Boolean) { if (current()) emitState() }
            override fun onPlaybackSuppressionReasonChanged(playbackSuppressionReason: Int) {
                if (current()) emitState()
            }
            override fun onPlayWhenReadyChanged(ready: Boolean, reason: Int) {
                if (
                    current() &&
                    !ready &&
                    reason != Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST &&
                    native.playbackSuppressionReason != Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS
                ) {
                    action("pause")
                }
            }
            override fun onPlayerError(error: PlaybackException) {
                if (!current()) return
                if (mirror + 1 < mirrors.size) {
                    val resume = native.currentPosition
                    mirror++
                    open(resume)
                } else emit("error")
            }
        }
        playbackListener = listener
        native.addListener(listener)
        val metadataBuilder = MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(creator)
        if (artworkUrl.startsWith("https://")) {
            metadataBuilder.setArtworkUri(Uri.parse(artworkUrl))
        }
        val item = MediaItem.Builder().setUri(mirrors[mirror])
            .setMediaId("$loadedGeneration:$attempt")
            .setMimeType("audio/mp4")
            .setMediaMetadata(metadataBuilder.build()).build()
        player?.setMediaItem(item, position)
        player?.prepare()
    }

    fun control(action: MusicAction) {
        when (action.type) {
            "play" -> player?.let { native ->
                if (native.playbackState == Player.STATE_IDLE && native.mediaItemCount > 0) {
                    native.prepare()
                }
                native.play()
            }
            "pause" -> player?.pause()
            "stop", "clear" -> {
                revision++
                playbackListener?.let { player?.removeListener(it) }
                playbackListener = null
                player?.stop(); player?.clearMediaItems(); generation++
            }
            "seek" -> player?.seekTo(((action.value ?: 0.0) * 1000).toLong())
            "volume" -> player?.volume = (action.value ?: 1.0).toFloat().coerceIn(0f, 1f)
        }
        emitState()
    }

    private fun emitState() {
        val native = player ?: return
        if (native.playbackState == Player.STATE_READY) {
            if (!native.isPlaying && native.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS) {
                return
            }
            emit(if (native.isPlaying) "playing" else "paused")
        }
    }

    private fun emit(event: String) {
        val native = player ?: return
        events?.send(JSObject().put("generation", generation).put("event", event)
            .put("position", native.currentPosition.coerceAtLeast(0) / 1000.0)
            .put("duration", if (native.duration > 0) native.duration / 1000.0 else expectedDuration))
    }

    fun releasePlayback() {
        generation++
        revision++
        playbackListener = null
        main.removeCallbacks(ticker)
        events = null
        session?.let { removeSession(it); it.release() }
        session = null
        player?.release(); player = null
    }

    override fun onDestroy() { releasePlayback(); super.onDestroy() }
}
