package com.imehc.androidupdater

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageInfo
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.result.ActivityResult
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

class AndroidUpdateFileProvider : FileProvider()

@InvokeArg
class InstallArgs {
    lateinit var path: String
    var expectedVersionCode: Long = 0
}

private class PendingInstall(
    val file: File,
    val targetVersionCode: Long,
    val invoke: Invoke,
) {
    var checkingVersion = false
}

@TauriPlugin
class AndroidUpdaterPlugin(private val activity: Activity) : Plugin(activity) {
    private var pending: PendingInstall? = null
    private var pendingSettings: Invoke? = null

    private fun packageInfo(): PackageInfo = activity.packageManager.getPackageInfo(activity.packageName, 0)

    private fun versionCode(info: PackageInfo): Long =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()

    private fun canRequestPackageInstalls(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || activity.packageManager.canRequestPackageInstalls()

    private fun reply(invoke: Invoke, outcome: String, extra: JSObject? = null) {
        val result = extra ?: JSObject()
        result.put("outcome", outcome)
        invoke.resolve(result)
    }

    @Command
    fun info(invoke: Invoke) {
        try {
            val info = packageInfo()
            reply(
                invoke,
                "ok",
                JSObject()
                    .put("packageName", activity.packageName)
                    .put("versionName", info.versionName ?: "")
                    .put("versionCode", versionCode(info))
                    .put("canRequestPackageInstalls", canRequestPackageInstalls()),
            )
        } catch (_: Exception) {
            invoke.reject("Unable to read Android package information")
        }
    }

    @Command
    fun install(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(InstallArgs::class.java)
            val file = File(args.path).canonicalFile
            val root = File(activity.cacheDir, "android-updates").canonicalFile
            require(file.parentFile == root)
            require(file.isFile && file.length() > 0L && file.extension.equals("apk", ignoreCase = true))
            require(args.expectedVersionCode > 0L)

            val current = packageInfo()
            val currentCode = versionCode(current)
            require(args.expectedVersionCode > currentCode)

            val archive = activity.packageManager.getPackageArchiveInfo(file.path, 0)
                ?: throw IllegalArgumentException("Invalid APK")
            require(archive.packageName == activity.packageName)
            require(versionCode(archive) == args.expectedVersionCode)

            activity.runOnUiThread {
                if (pending != null || pendingSettings != null) {
                    reply(invoke, "busy")
                    return@runOnUiThread
                }
                try {
                    if (!canRequestPackageInstalls()) {
                        reply(invoke, "permission_required")
                        return@runOnUiThread
                    }
                    val uri = FileProvider.getUriForFile(
                        activity,
                        "${activity.packageName}.mftp-android-updater",
                        file,
                    )
                    val intent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(uri, "application/vnd.android.package-archive")
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        // Starting a new task would immediately cancel the result callback.
                        putExtra(Intent.EXTRA_RETURN_RESULT, true)
                    }
                    pending = PendingInstall(file, args.expectedVersionCode, invoke)
                    startActivityForResult(invoke, intent, "installResult")
                } catch (_: Exception) {
                    pending = null
                    reply(invoke, "failed")
                }
            }
        } catch (_: Exception) {
            reply(invoke, "invalid")
        }
    }

    @Command
    fun openInstallSettings(invoke: Invoke) {
        activity.runOnUiThread {
            if (pending != null || pendingSettings != null) {
                invoke.reject("Another Android update is in progress")
                return@runOnUiThread
            }
            try {
                if (canRequestPackageInstalls()) {
                    invoke.resolve()
                    return@runOnUiThread
                }
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${activity.packageName}"),
                )
                pendingSettings = invoke
                startActivityForResult(invoke, intent, "settingsResult")
            } catch (_: Exception) {
                pendingSettings = null
                invoke.reject("Unable to open Android install settings")
            }
        }
    }

    @ActivityCallback
    fun settingsResult(invoke: Invoke, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        finishSettings(invoke)
    }

    private fun finishSettings(invoke: Invoke) {
        if (pendingSettings !== invoke) return
        pendingSettings = null
        // Settings result codes vary by vendor. Check the permission on return.
        val granted = try { canRequestPackageInstalls() } catch (_: Exception) { false }
        if (granted) invoke.resolve()
        else invoke.reject("Android install permission is required")
    }

    @ActivityCallback
    fun installResult(invoke: Invoke, result: ActivityResult) {
        val job = pending ?: return
        if (job.invoke !== invoke) return
        when (result.resultCode) {
            Activity.RESULT_OK -> checkInstallation(job)
            Activity.RESULT_CANCELED -> finishInstall(job, "cancelled")
            else -> finishInstall(job, "failed")
        }
    }

    private fun finishInstall(job: PendingInstall, outcome: String) {
        if (pending !== job) return
        pending = null
        reply(job.invoke, outcome)
    }

    private fun checkInstallation(job: PendingInstall) {
        if (job.checkingVersion) return
        job.checkingVersion = true
        launchWhenInstalled(job, 0)
    }

    private fun launchWhenInstalled(job: PendingInstall, attempt: Int) {
        // A delayed check from onResume must never complete a newer attempt.
        if (pending !== job) return
        val installed = try { versionCode(packageInfo()) >= job.targetVersionCode } catch (_: Exception) { false }
        if (installed) {
            finishInstall(job, "installed")
            try {
                job.file.delete()
                val launch = activity.packageManager.getLaunchIntentForPackage(activity.packageName)
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    activity.startActivity(launch)
                }
            } catch (_: Exception) {
                // Installation already succeeded even if relaunch is unavailable.
            }
        } else if (attempt < 12) {
            activity.window.decorView.postDelayed({ launchWhenInstalled(job, attempt + 1) }, 250L)
        } else {
            finishInstall(job, "unknown")
        }
    }

    override fun onResume(activity: AppCompatActivity) {
        if (this.activity !== activity) return
        pendingSettings?.let(::finishSettings)
        pending?.let(::checkInstallation)
    }

    override fun onDestroy(activity: AppCompatActivity) {
        if (this.activity !== activity) return
        pendingSettings?.let {
            pendingSettings = null
            it.reject("Android install settings were closed")
        }
        pending?.let { finishInstall(it, "cancelled") }
    }
}
