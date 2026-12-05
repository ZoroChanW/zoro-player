package com.zoro.player

import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface

/** Exposed to the web UI as `window.ZoroNative`. */
class ZoroBridge(private val ctx: Context) {
    @JavascriptInterface
    fun updateMedia(title: String, artist: String, playing: Boolean, posMs: Long, durMs: Long, coverB64: String) {
        MediaState.title = title
        MediaState.artist = artist
        MediaState.playing = playing
        MediaState.posMs = posMs
        MediaState.durMs = durMs
        if (coverB64.isNotEmpty()) {
            try {
                val b = Base64.decode(coverB64, Base64.DEFAULT)
                MediaState.cover = BitmapFactory.decodeByteArray(b, 0, b.size)
            } catch (_: Exception) {}
        }
        val svc = MediaState.service
        if (svc != null) {
            svc.refresh()
        } else if (playing) {
            try {
                val i = Intent(ctx, MediaService::class.java)
                if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
            } catch (_: Exception) {}
        }
    }

    @JavascriptInterface
    fun clearCover() { MediaState.cover = null }

    @JavascriptInterface
    fun stopMedia() {
        ctx.stopService(Intent(ctx, MediaService::class.java))
    }

    @JavascriptInterface
    fun hasAllFilesAccess(): Boolean =
        if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager() else true

    /** Opens the "All files access" screen for this app (needed to edit tags of files on shared storage). */
    @JavascriptInterface
    fun requestAllFilesAccess() {
        try {
            val i = if (Build.VERSION.SDK_INT >= 30)
                Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + ctx.packageName))
            else
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.packageName))
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(i)
        } catch (e: Exception) {
            try {
                ctx.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: Exception) {}
        }
    }
}
