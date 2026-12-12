package com.imehc.music

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class MusicTrack {
    var title = ""
    var creator = ""
    var artworkUrl = ""
    var durationSeconds = 0.0
}

@InvokeArg
class MusicStream {
    var url = ""
    var backups: List<String> = emptyList()
    var localPath: String? = null
}

@InvokeArg
class LoadArgs {
    var generation = 0L
    var track = MusicTrack()
    var stream = MusicStream()
    var position = 0.0
    var volume = 1f
    var playing = true
    var events: Channel? = null
}

@InvokeArg
class MusicAction {
    var type = ""
    var value: Double? = null
}

@InvokeArg
class ControlArgs { var action = MusicAction() }

@InvokeArg
class CapabilitiesArgs {
    var canPrevious = true
    var canNext = true
    var queueIndex = 0
    var queueCount = 0
}

@TauriPlugin
class NativeMusicPlugin(private val activity: Activity) : Plugin(activity) {
    private var service: MusicPlaybackService? = null
    private val waiting = mutableListOf<Pair<Invoke, LoadArgs>>()
    private var bound = false
    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            service = (binder as? MusicPlaybackService.LocalBinder)?.service
            val pending = waiting.toList()
            waiting.clear()
            pending.forEach { (invoke, args) -> performLoad(invoke, args) }
        }
        override fun onServiceDisconnected(name: ComponentName?) { service = null }
    }

    @Command
    fun load(invoke: Invoke) {
        val args = invoke.parseArgs(LoadArgs::class.java)
        activity.runOnUiThread {
            if (service != null) { performLoad(invoke, args); return@runOnUiThread }
            if (waiting.size >= 8) { invoke.reject("Music service busy"); return@runOnUiThread }
            waiting.add(Pair(invoke, args))
            if (!bound) {
                bound = activity.bindService(Intent(activity, MusicPlaybackService::class.java), connection, Context.BIND_AUTO_CREATE)
                if (!bound) {
                    waiting.forEach { it.first.reject("Music service unavailable") }
                    waiting.clear()
                }
            }
        }
    }

    private fun performLoad(invoke: Invoke, args: LoadArgs) {
        try { service?.load(args) ?: throw IllegalStateException(); invoke.resolve() }
        catch (_: Exception) { invoke.reject("Music load failed") }
    }

    @Command
    fun control(invoke: Invoke) {
        val args = invoke.parseArgs(ControlArgs::class.java)
        activity.runOnUiThread {
            try { service?.control(args.action); invoke.resolve() }
            catch (_: Exception) { invoke.reject("Music control failed") }
        }
    }

    @Command
    fun capabilities(invoke: Invoke) {
        val args = invoke.parseArgs(CapabilitiesArgs::class.java)
        activity.runOnUiThread {
            service?.setCapabilities(args)
            invoke.resolve()
        }
    }

    @Command
    fun shutdown(invoke: Invoke) {
        activity.runOnUiThread {
            service?.releasePlayback()
            waiting.forEach { it.first.reject("Music stopped") }
            waiting.clear()
            if (bound) activity.unbindService(connection)
            bound = false
            service = null
            activity.stopService(Intent(activity, MusicPlaybackService::class.java))
            invoke.resolve()
        }
    }
}
