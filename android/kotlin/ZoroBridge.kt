package com.zoro.player

import android.content.ContentValues
import android.content.Context
import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface

/** First-run state. Kept in noBackupFilesDir so a restored cloud backup can never fake "already set up". */
object Setup {
    private fun flag(c: Context) = java.io.File(c.noBackupFilesDir, "setup_done")
    /** true = freshly installed (not updated) and the setup has not been finished yet */
    fun fresh(c: Context): Boolean {
        if (flag(c).exists()) return false
        return try {
            val pi = c.packageManager.getPackageInfo(c.packageName, 0)
            pi.lastUpdateTime - pi.firstInstallTime < 120_000
        } catch (_: Exception) { false }
    }
    fun done(c: Context) { try { flag(c).writeText("1") } catch (_: Exception) {} }
}

/**
 * Lists the device's audio from MediaStore (instant — Android already indexed it) into a JSON file the Rust side reads,
 * so a scan does not have to walk the whole storage. The file goes through the cache dir, never through the JS bridge.
 */
object MediaList {
    @Volatile private var state = ""        // "" = running / never started, "ok:<count>:<path>", "err:<why>"
    @Volatile private var running = false

    fun state(): String = if (running) "" else state

    fun start(ctx: Context) {
        if (running) return
        running = true; state = ""
        val app = ctx.applicationContext
        Thread {
            val t0 = System.currentTimeMillis()
            try {
                val tmp = java.io.File(app.cacheDir, "mediastore.tmp")
                val out = java.io.File(app.cacheDir, "mediastore.json")
                val n = dump(app, tmp)
                if (!tmp.renameTo(out)) { tmp.copyTo(out, true); tmp.delete() }
                Diag.log("mediastore: $n audio files listed in ${System.currentTimeMillis() - t0} ms")
                state = "ok:$n:${out.absolutePath}"
            } catch (e: Throwable) {
                Diag.log("mediastore: failed ${e.javaClass.simpleName} ${e.message}")
                state = "err:${e.javaClass.simpleName}"
            } finally { running = false }
        }.start()
    }

    private fun dump(c: Context, to: java.io.File): Int {
        val a = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        val cols = mutableListOf(
            MediaStore.Audio.Media.DATA, MediaStore.Audio.Media.SIZE, MediaStore.Audio.Media.DATE_MODIFIED,
            MediaStore.Audio.Media.DATE_ADDED, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.YEAR
        )
        val withGenre = Build.VERSION.SDK_INT >= 30
        if (withGenre) cols.add(MediaStore.Audio.Media.GENRE)
        var n = 0
        val cur = c.contentResolver.query(a, cols.toTypedArray(), null, null, null) ?: throw IllegalStateException("no cursor")
        cur.use { q ->
            android.util.JsonWriter(java.io.BufferedWriter(java.io.OutputStreamWriter(java.io.FileOutputStream(to), Charsets.UTF_8), 1 shl 16)).use { w ->
                w.beginArray()
                while (q.moveToNext()) {
                    val path = q.getString(0) ?: continue
                    w.beginObject()
                    w.name("p").value(path)
                    w.name("s").value(q.getLong(1))
                    w.name("m").value(q.getLong(2))
                    w.name("ad").value(q.getLong(3))
                    w.name("t").value(q.getString(4) ?: "")
                    w.name("a").value(q.getString(5) ?: "")
                    w.name("al").value(q.getString(6) ?: "")
                    w.name("d").value(q.getLong(7))
                    w.name("y").value(q.getLong(8))
                    if (withGenre) w.name("g").value(q.getString(9) ?: "")
                    w.endObject()
                    n++
                }
                w.endArray()
            }
        }
        return n
    }
}

/** Exposed to the web UI as `window.ZoroNative`. */
class ZoroBridge(private val ctx: Context) {
    @JavascriptInterface
    fun updateMedia(title: String, artist: String, playing: Boolean, posMs: Long, durMs: Long, coverB64: String, fav: Boolean) {
        MediaState.app = ctx.applicationContext
        MediaState.fav = fav
        MediaState.title = title
        MediaState.artist = artist
        MediaState.playing = playing
        MediaState.posMs = posMs
        MediaState.durMs = durMs
        MediaState.posAt = System.currentTimeMillis()
        if (!MediaState.nativeMode && MediaState.queue.isNotEmpty()) QueueStore.savePos(ctx, MediaState.qIndex, posMs)
        if (coverB64.isNotEmpty()) {
            try {
                val b = Base64.decode(coverB64, Base64.DEFAULT)
                MediaState.cover = BitmapFactory.decodeByteArray(b, 0, b.size)
            } catch (_: Exception) {}
        }
        var coverBytes: ByteArray? = null
        if (coverB64.isNotEmpty()) { try { coverBytes = Base64.decode(coverB64, Base64.DEFAULT) } catch (_: Exception) {} }
        WidgetUi.save(ctx, title, artist, playing, fav, posMs, durMs, coverBytes)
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

    /** Opens the project's GitHub page in the browser (manual update). */
    @JavascriptInterface
    fun openUrl(url: String) {
        if (!url.startsWith("https://github.com/ZoroChanW/zoro-player")) return
        try { ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
    }

    /** Opens a web link (https only) in the browser / the platform's own app. */
    @JavascriptInterface
    fun openLink(url: String) {
        if (!url.startsWith("https://") && !url.startsWith("http://")) return
        try { ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
    }

    /** Opens the (fixed) donation page in the browser. */
    @JavascriptInterface
    fun openDonate() {
        try { ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://donofa.com/zorochanw")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
    }

    /** Saves a small text file (backup / playlist) into the public Downloads folder; returns a readable location or "" on failure. */
    @JavascriptInterface
    fun saveText(name: String, mime: String, content: String): String {
        return try {
            if (Build.VERSION.SDK_INT >= 29) {
                val v = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, name)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val uri = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: return ""
                ctx.contentResolver.openOutputStream(uri)?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
                "Download/" + name
            } else {
                val f = java.io.File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), name)
                f.writeText(content)
                f.path
            }
        } catch (e: Exception) { Diag.log("saveText failed: " + e); "" }
    }

    /** start listing MediaStore audio in the background; poll [mediaStoreState] */
    /** after the tag editor rewrote / renamed files: make Android re-read them (paths separated by newlines), otherwise the library keeps showing the old tags */
    @JavascriptInterface
    fun scanFiles(paths: String) {
        try {
            val list = paths.split('\n').filter { it.isNotBlank() }.toTypedArray()
            if (list.isNotEmpty()) MediaScannerConnection.scanFile(ctx.applicationContext, list, null, null)
        } catch (e: Exception) { Diag.log("scanFiles failed: ${e.message}") }
    }

    @JavascriptInterface
    fun mediaStoreDump() { MediaList.start(ctx) }

    /** "" while running, "ok:<count>:<json file>" or "err:<why>" */
    @JavascriptInterface
    fun mediaStoreState(): String = MediaList.state()

    @JavascriptInterface
    fun diagLog(msg: String) { Diag.log("js: $msg") }

    @JavascriptInterface
    fun diagRead(): String = Diag.read()

    @JavascriptInterface
    fun diagClear() { Diag.clear() }

    @JavascriptInterface
    fun hasPending(): Boolean = MediaState.pending != null

    @JavascriptInterface
    fun takePending(): String { val c = MediaState.pending ?: ""; MediaState.pending = null; return c }

    /** Widget extras: progress tick, current lyric lines, look (theme = dark | light | cover). */
    @JavascriptInterface
    fun setWidgetPos(posMs: Long, durMs: Long, playing: Boolean) {
        if (!MediaState.nativeMode) { MediaState.posMs = posMs; MediaState.posAt = System.currentTimeMillis() }
        WidgetUi.progress(ctx, posMs, durMs, playing)
    }

    /** The play queue in play order (window around the current track): used to keep playing when the app is closed. */
    @JavascriptInterface
    fun setQueue(json: String, index: Int, repeat: String) {
        if (MediaState.nativeMode) return
        MediaState.queue = QueueStore.parse(json)
        MediaState.qIndex = index.coerceIn(0, (MediaState.queue.size - 1).coerceAtLeast(0))
        MediaState.repeat = repeat
        QueueStore.save(ctx, json, MediaState.qIndex, repeat)
    }

    /** "" or {"path","pos","playing"} when the native player is playing (the app was closed and is now open again). */
    @JavascriptInterface
    fun nativeState(): String = NativePlayer.stateJson()

    /** where the saved queue stopped (also advanced by the native player): {"path","pos","nat"} or "" */
    @JavascriptInterface
    fun savedState(): String = QueueStore.savedJson(ctx)

    @JavascriptInterface
    fun nativeRelease() { NativePlayer.release() }

    /** Synced lyrics of the playing track as [[seconds, text], …] so the widgets keep showing them when the app is closed. */
    private fun audioPerm() = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE

    /** Is access to the device's audio files granted? */
    @JavascriptInterface
    fun audioPermission(): Boolean = ctx.checkSelfPermission(audioPerm()) == PackageManager.PERMISSION_GRANTED

    /** Shows the system dialog(s): audio access (+ notifications on Android 13+). Called from the first-run setup. */
    @JavascriptInterface
    fun requestAudioPermission() {
        val a = MediaState.activity ?: return
        a.runOnUiThread {
            val perms = ArrayList<String>()
            perms.add(audioPerm())
            if (Build.VERSION.SDK_INT >= 33) perms.add(Manifest.permission.POST_NOTIFICATIONS)
            val need = perms.filter { a.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
            if (need.isNotEmpty()) a.requestPermissions(need.toTypedArray(), 1)
        }
    }

    /** The first-run setup is finished (or not needed): from now on the app asks for permissions itself at start-up. */
    @JavascriptInterface
    fun setSetupDone() { Setup.done(ctx) }

    /** true on a fresh install whose first-run setup has not been finished yet */
    @JavascriptInterface
    fun isFreshSetup(): Boolean = Setup.fresh(ctx)

    @JavascriptInterface
    fun setLyrics(path: String, json: String) { NativeLyrics.set(ctx, path, json) }

    @JavascriptInterface
    fun setWidgetLyric(prev: String, cur: String, next: String) { WidgetUi.lyric(ctx, prev, cur, next) }

    @JavascriptInterface
    fun setWidgetStyle(theme: String, opacity: Int) { WidgetUi.style(ctx, theme, opacity) }

    /** Tints the status / navigation bars with the app theme. [bg] is "#rrggbb"; [lightIcons] = white icons. */
    @JavascriptInterface
    fun setSystemBars(bg: String, lightIcons: Boolean) {
        val a = ctx as? android.app.Activity ?: return
        a.runOnUiThread {
            try {
                val c = android.graphics.Color.parseColor(bg)
                a.window.statusBarColor = c
                // edge-to-edge (Android 15+) ignores statusBarColor: the strip behind the bars shows the window background
                a.window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(c))
                a.window.decorView.setBackgroundColor(c)
                a.window.navigationBarColor = c
                if (Build.VERSION.SDK_INT >= 30) {
                    val m = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                    a.window.insetsController?.setSystemBarsAppearance(if (lightIcons) 0 else m, m)
                } else {
                    @Suppress("DEPRECATION")
                    a.window.decorView.systemUiVisibility = if (lightIcons) 0 else (android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
                }
            } catch (_: Exception) {}
        }
    }

    /** Status bar = [top] (the app's wallpaper colour at the top edge), navigation bar = [nav]. */
    @JavascriptInterface
    fun setSystemBars2(top: String, nav: String, lightIcons: Boolean) {
        val a = ctx as? android.app.Activity ?: return
        a.runOnUiThread {
            try {
                val t = android.graphics.Color.parseColor(top); val n = android.graphics.Color.parseColor(nav)
                a.window.statusBarColor = t
                a.window.navigationBarColor = n
                val g = android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(t, t, n, n))
                a.window.setBackgroundDrawable(g)
                if (Build.VERSION.SDK_INT >= 30) {
                    val m = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                    a.window.insetsController?.setSystemBarsAppearance(if (lightIcons) 0 else m, m)
                } else {
                    @Suppress("DEPRECATION")
                    a.window.decorView.systemUiVisibility = if (lightIcons) 0 else (android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
                }
            } catch (_: Exception) {}
        }
    }

    @JavascriptInterface
    fun clearCover() { MediaState.cover = null; WidgetUi.clearCover(ctx) }

    @JavascriptInterface
    fun stopMedia() {
        NativePlayer.release()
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
