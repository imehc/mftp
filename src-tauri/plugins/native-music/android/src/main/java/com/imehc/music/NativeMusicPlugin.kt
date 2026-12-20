package com.imehc.music

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Handler
import android.os.IBinder
import android.os.Looper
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
    private val appContext: Context = activity.applicationContext
    private val main = Handler(Looper.getMainLooper())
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
        override fun onServiceDisconnected(name: ComponentName?) {
            service = null
            bound = false
        }
        override fun onBindingDied(name: ComponentName?) {
            service = null
            bound = false
            failWaiting("Music service disconnected")
        }
        override fun onNullBinding(name: ComponentName?) {
            service = null
            bound = false
            failWaiting("Music service unavailable")
        }
    }

    private fun failWaiting(reason: String) {
        val pending = waiting.toList()
        waiting.clear()
        pending.forEach { it.first.reject(reason) }
    }

    @Command
    fun load(invoke: Invoke) {
        val args = invoke.parseArgs(LoadArgs::class.java)
        main.post {
            val intent = Intent(appContext, MusicPlaybackService::class.java)
            if (args.playing) {
                try { appContext.startService(intent) } catch (_: Exception) {}
            }
            if (service != null) { performLoad(invoke, args); return@post }
            if (waiting.size >= 8) { invoke.reject("Music service busy"); return@post }
            waiting.add(Pair(invoke, args))
            if (!bound) {
                bound = appContext.bindService(intent, connection, Context.BIND_AUTO_CREATE)
                if (!bound) failWaiting("Music service unavailable")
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
        main.post {
            try { service?.control(args.action); invoke.resolve() }
            catch (_: Exception) { invoke.reject("Music control failed") }
        }
    }

    @Command
    fun capabilities(invoke: Invoke) {
        val args = invoke.parseArgs(CapabilitiesArgs::class.java)
        main.post {
            service?.setCapabilities(args)
            invoke.resolve()
        }
    }

    @Command
    fun shutdown(invoke: Invoke) {
        main.post {
            service?.releasePlayback()
            failWaiting("Music stopped")
            if (bound) {
                try { appContext.unbindService(connection) } catch (_: Exception) {}
            }
            bound = false
            service = null
            appContext.stopService(Intent(appContext, MusicPlaybackService::class.java))
            invoke.resolve()
        }
    }
}
