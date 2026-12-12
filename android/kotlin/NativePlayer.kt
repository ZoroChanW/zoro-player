package com.zoro.player

import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import org.json.JSONArray
import org.json.JSONObject

class QItem(val path: String, val title: String, val artist: String, val album: String, val durMs: Long)

/** The play queue (window around the current track, in play order) mirrored from the web UI, kept on disk. */
object QueueStore {
    private fun prefs(c: Context) = c.getSharedPreferences("zoro_q", Context.MODE_PRIVATE)

    fun parse(json: String): List<QItem> = try {
        val a = JSONArray(json)
        (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            QItem(o.optString("p"), o.optString("t"), o.optString("a"), o.optString("al"), o.optLong("d"))
        }.filter { it.path.isNotEmpty() }
    } catch (_: Exception) { emptyList() }

    fun save(c: Context, json: String, index: Int, repeat: String) {
        prefs(c).edit().putString("items", json).putInt("index", index).putString("repeat", repeat).apply()
    }
    fun savePos(c: Context, index: Int, posMs: Long, native: Boolean = false) {
        val e = prefs(c).edit().putInt("index", index).putLong("pos", posMs)
        if (native) e.putLong("nat", System.currentTimeMillis())
        e.apply()
    }

    /** {"path","pos","nat"} of the saved queue position, for the web UI to resume from after a restart ("" if none) */
    fun savedJson(c: Context): String {
        val p = prefs(c)
        val items = parse(p.getString("items", "") ?: "")
        val it = items.getOrNull(p.getInt("index", 0)) ?: return ""
        return JSONObject().put("path", it.path).put("pos", p.getLong("pos", 0)).put("nat", p.getLong("nat", 0)).toString()
    }

    /** loads the saved queue into [MediaState] (cold start with no web UI). false if there is none */
    fun load(c: Context): Boolean {
        val p = prefs(c)
        val items = parse(p.getString("items", "") ?: "")
        if (items.isEmpty()) return false
        MediaState.queue = items
        MediaState.qIndex = p.getInt("index", 0).coerceIn(0, items.size - 1)
        MediaState.repeat = p.getString("repeat", "off") ?: "off"
        MediaState.posMs = p.getLong("pos", 0)
        return true
    }
}

/**
 * Plays the queue natively (MediaPlayer) while the web UI is not there — after the app was swiped away, or when a widget /
 * notification button is pressed with the app closed. No equalizer / ReplayGain / crossfade here: it is a safety net that
 * keeps the music going until the person presses ✕. Opening the app hands playback back to the web UI.
 */
/** Synced lyrics of the current track, handed over by the web UI (saved to disk so a cold start can still show them). */
object NativeLyrics {
    private var path = ""
    private var times = DoubleArray(0)
    private var texts = arrayOf<String>()
    private fun file(c: Context) = java.io.File(c.filesDir, "native_lyrics.json")
    fun set(c: Context, p: String, json: String) {
        try { file(c).writeText(JSONObject().put("path", p).put("lines", JSONArray(json)).toString()) } catch (_: Exception) {}
        parse(p, json)
    }
    private fun parse(p: String, json: String) {
        try {
            val a = JSONArray(json)
            times = DoubleArray(a.length()) { a.getJSONArray(it).getDouble(0) }
            texts = Array(a.length()) { a.getJSONArray(it).getString(1) }
            path = p
        } catch (_: Exception) { path = ""; times = DoubleArray(0); texts = arrayOf() }
    }
    fun forTrack(c: Context, p: String) {
        if (path == p) return
        path = ""; times = DoubleArray(0); texts = arrayOf()
        try {
            val o = JSONObject(file(c).readText())
            if (o.getString("path") == p) parse(p, o.getJSONArray("lines").toString())
        } catch (_: Exception) {}
    }
    fun has(p: String) = path == p && times.isNotEmpty()
    /** index of the line at [posMs], -1 before the first one */
    fun index(posMs: Long): Int {
        val t = posMs / 1000.0
        var lo = 0; var hi = times.size - 1; var r = -1
        while (lo <= hi) { val m = (lo + hi) / 2; if (times[m] <= t) { r = m; lo = m + 1 } else hi = m - 1 }
        return r
    }
    fun text(i: Int) = texts.getOrNull(i) ?: ""
}

object NativePlayer {
    private var mp: MediaPlayer? = null
    private var errors = 0
    private var preparing = false
    private var wantPlay = false
    private var ctx: Context? = null
    private var lyIdx = -2
    private var saveTick = 0
    private val handler = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() {
            val c = ctx
            if (c != null && MediaState.nativeMode) {
                tick(c)
                handler.postDelayed(this, 1000)
            }
        }
    }
    private fun tick(c: Context) {
        val pos = position()
        MediaState.posMs = pos
        if (!preparing && ++saveTick % 4 == 0) QueueStore.savePos(c, MediaState.qIndex, pos, true)
        if (saveTick % 15 == 0) Diag.log("native: alive pos=${pos}ms playing=${MediaState.playing}")
        val playing = if (preparing) wantPlay else try { mp?.isPlaying ?: false } catch (_: Exception) { false }
        if (playing != MediaState.playing) { MediaState.playing = playing; MediaState.service?.refresh() }
        WidgetUi.progress(c, pos, MediaState.durMs, playing)
        val path = MediaState.queue.getOrNull(MediaState.qIndex)?.path ?: return
        if (NativeLyrics.has(path)) {
            val i = NativeLyrics.index(pos)
            if (i != lyIdx) { lyIdx = i; WidgetUi.lyric(c, if (i > 0) NativeLyrics.text(i - 1) else "", if (i >= 0) NativeLyrics.text(i) else "", NativeLyrics.text(i + 1)) }
        }
    }

    fun active() = MediaState.nativeMode

    fun position(): Long = try { if (preparing) MediaState.posMs else mp?.currentPosition?.toLong() ?: MediaState.posMs } catch (_: Exception) { MediaState.posMs }

    private fun startService(c: Context) {
        try {
            val i = Intent(c, MediaService::class.java)
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i)
        } catch (e: Exception) { Diag.log("native: could not start service: $e") }
    }

    private fun drop() { try { mp?.release() } catch (_: Exception) {}; mp = null }

    /* A native player prepared in advance while the web UI plays in the background, so that when the app is swiped away
       the music is handed over within a few milliseconds (some systems kill the whole app a moment after the swipe). */
    private var armed: MediaPlayer? = null
    private var armedIdx = -1
    @Volatile private var armedReady = false

    fun arm(c: Context) {
        if (MediaState.nativeMode || !MediaState.playing) return
        val i = MediaState.qIndex
        val it = MediaState.queue.getOrNull(i) ?: return
        if (armed != null && armedIdx == i) return
        disarm()
        try {
            val p = MediaPlayer()
            p.setAudioAttributes(AudioAttributes.Builder().setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).setUsage(AudioAttributes.USAGE_MEDIA).build())
            p.setWakeMode(c.applicationContext, PowerManager.PARTIAL_WAKE_LOCK)
            p.setDataSource(it.path)
            p.setOnPreparedListener { armedReady = true; Diag.log("native: armed #$i") }
            p.setOnErrorListener { _, w, e -> Diag.log("native: arm error $w/$e"); disarm(); true }
            armed = p; armedIdx = i; armedReady = false
            p.prepareAsync()
        } catch (e: Exception) { Diag.log("native: arm failed: $e"); disarm() }
    }

    fun disarm() {
        try { armed?.release() } catch (_: Exception) {}
        armed = null; armedIdx = -1; armedReady = false
    }

    private fun takeArmed(index: Int): MediaPlayer? {
        val p = armed
        if (p == null || !armedReady || armedIdx != index) return null
        armed = null; armedIdx = -1; armedReady = false
        return p
    }

    fun open(c: Context, index: Int, posMs: Long, play: Boolean) {
        val q = MediaState.queue
        if (index !in q.indices) return
        MediaState.nativeMode = true
        ctx = c.applicationContext
        MediaState.qIndex = index
        val it = q[index]
        drop()
        preparing = true; wantPlay = play; lyIdx = -2
        // armed player: sound first (ms), bookkeeping after
        var pre = takeArmed(index)
        if (pre == null) disarm()
        if (pre != null) {
            try {
                pre.setOnCompletionListener { next(c, true) }
                pre.setOnErrorListener { _, w, e ->
                    Diag.log("native: error $w/$e")
                    preparing = false
                    if (++errors < 4) next(c, true) else { MediaState.playing = false; refresh() }
                    true
                }
                if (posMs > 0) pre.seekTo(posMs.toInt())
                if (play) pre.start()
                mp = pre; preparing = false; errors = 0
                Diag.log("native: adopted the armed player (playing=${try { pre.isPlaying } catch (_: Exception) { false }})")
            } catch (e: Exception) { Diag.log("native: adopt failed: $e"); try { pre.release() } catch (_: Exception) {}; pre = null; mp = null; preparing = true }
        }
        NativeLyrics.forTrack(c.applicationContext, it.path)
        MediaState.title = it.title.ifEmpty { it.path.substringAfterLast('/').substringBeforeLast('.') }
        MediaState.artist = it.artist
        MediaState.durMs = it.durMs
        MediaState.fav = false
        MediaState.posMs = posMs
        MediaState.playing = play
        QueueStore.savePos(c, index, posMs, true)
        var art: ByteArray? = null
        try {
            val r = MediaMetadataRetriever()
            r.setDataSource(it.path)
            art = r.embeddedPicture
            r.release()
        } catch (_: Exception) {}
        MediaState.cover = art?.let {
            try {
                val o = BitmapFactory.Options().apply { inSampleSize = 2 }
                BitmapFactory.decodeByteArray(it, 0, it.size, o)
            } catch (_: Exception) { null }
        }
        if (art != null) WidgetUi.save(c, MediaState.title, MediaState.artist, play, false, posMs, MediaState.durMs, art)
        else { WidgetUi.clearCover(c); WidgetUi.save(c, MediaState.title, MediaState.artist, play, false, posMs, MediaState.durMs, null) }
        Diag.log("native: open #$index ${it.path.substringAfterLast('/')} at ${posMs}ms play=$play")
        if (pre != null) { startService(c); refresh(); handler.removeCallbacks(ticker); handler.postDelayed(ticker, 1000); return }
        val p = MediaPlayer()
        try {
            p.setAudioAttributes(AudioAttributes.Builder().setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).setUsage(AudioAttributes.USAGE_MEDIA).build())
            p.setWakeMode(c.applicationContext, PowerManager.PARTIAL_WAKE_LOCK)
            p.setDataSource(it.path)
            p.setOnPreparedListener { m ->
                try {
                    if (posMs > 0) m.seekTo(posMs.toInt())
                    if (wantPlay) m.start()
                    if (MediaState.durMs <= 0) MediaState.durMs = m.duration.toLong()
                } catch (_: Exception) {}
                preparing = false
                errors = 0
                Diag.log("native: prepared, playing=${try { m.isPlaying } catch (_: Exception) { false }}")
                refresh()
            }
            p.setOnCompletionListener { next(c, true) }
            p.setOnErrorListener { _, w, e ->
                Diag.log("native: error $w/$e")
                preparing = false
                if (++errors < 4) next(c, true) else { MediaState.playing = false; refresh() }
                true
            }
            mp = p
            p.prepareAsync()
        } catch (e: Exception) {
            Diag.log("native: open failed: $e")
            drop()
            if (++errors < 4) next(c, true)
        }
        startService(c)
        refresh()
        handler.removeCallbacks(ticker); handler.postDelayed(ticker, 1000)
    }

    private fun refresh() {
        MediaState.posMs = position()
        MediaState.playing = if (preparing) wantPlay else try { mp?.isPlaying ?: false } catch (_: Exception) { false }
        MediaState.service?.refresh()
        ctx?.let { WidgetUi.progress(it, MediaState.posMs, MediaState.durMs, MediaState.playing) }
    }

    fun next(c: Context, auto: Boolean) {
        val q = MediaState.queue
        if (q.isEmpty()) return
        val i = MediaState.qIndex
        if (auto && MediaState.repeat == "one") { open(c, i, 0, true); return }
        var n = i + 1
        if (n >= q.size) {
            if (MediaState.repeat == "all" || !auto) n = 0
            else { try { mp?.pause(); mp?.seekTo(0) } catch (_: Exception) {}; refresh(); return }
        }
        open(c, n, 0, true)
    }

    private fun prev(c: Context) {
        val q = MediaState.queue
        if (q.isEmpty()) return
        if (position() > 3000) { try { mp?.seekTo(0) } catch (_: Exception) {}; refresh(); return }
        open(c, if (MediaState.qIndex - 1 < 0) q.size - 1 else MediaState.qIndex - 1, 0, true)
    }

    fun handle(c: Context, cmd: String) {
        val p = mp
        when {
            cmd == "play" -> {
                wantPlay = true
                try { if (p == null) open(c, MediaState.qIndex, MediaState.posMs, true) else if (!preparing) p.start() } catch (_: Exception) {}
                refresh()
            }
            cmd == "pause" -> { wantPlay = false; try { if (!preparing) p?.pause() } catch (_: Exception) {}; QueueStore.savePos(c, MediaState.qIndex, position(), true); refresh() }
            cmd == "toggle" -> handle(c, if (MediaState.playing) "pause" else "play")
            cmd == "next" -> next(c, false)
            cmd == "prev" -> prev(c)
            cmd == "close" -> close(c)
            cmd.startsWith("seek:") -> { try { p?.seekTo(cmd.substring(5).toInt()) } catch (_: Exception) {}; refresh() }
            else -> Diag.log("native: ignored $cmd")
        }
    }

    /** Called when the app's window goes away while music plays: carry on from where the web UI stopped. */
    fun takeOver(c: Context) {
        if (!MediaState.playing || MediaState.queue.isEmpty() || MediaState.nativeMode) { Diag.log("native: no takeover (playing=${MediaState.playing}, queue=${MediaState.queue.size}, native=${MediaState.nativeMode})"); return }
        val pos = MediaState.posMs + (System.currentTimeMillis() - MediaState.posAt).coerceIn(0, 6000)
        Diag.log("native: taking over at ${pos}ms")
        open(c.applicationContext, MediaState.qIndex, pos, true)
    }

    /** No web UI at all (widget / notification button with the app closed). false if there is no saved queue. */
    fun coldStart(c: Context, cmd: String): Boolean {
        if (MediaState.queue.isEmpty() && !QueueStore.load(c)) return false
        val q = MediaState.queue
        val i = MediaState.qIndex
        when (cmd) {
            "play", "toggle" -> open(c, i, MediaState.posMs, true)
            "next" -> open(c, (i + 1) % q.size, 0, true)
            "prev" -> open(c, if (i - 1 < 0) q.size - 1 else i - 1, 0, true)
            else -> return false
        }
        return true
    }

    /** For the web UI when the app is opened again: what is playing natively right now. */
    fun stateJson(): String {
        if (!MediaState.nativeMode) return ""
        val it = MediaState.queue.getOrNull(MediaState.qIndex) ?: return ""
        return JSONObject().put("path", it.path).put("pos", position()).put("playing", MediaState.playing).toString()
    }

    /** Stops the native player (the web UI takes over, or ✕ was pressed). */
    fun release() {
        handler.removeCallbacks(ticker)
        preparing = false
        drop()
        MediaState.nativeMode = false
    }

    fun close(c: Context) {
        release()
        MediaState.playing = false
        MediaState.title = ""
        WidgetUi.save(c, "", "", false, false, 0, 0, null)
        MediaState.service?.shutdown() ?: try { c.stopService(Intent(c, MediaService::class.java)) } catch (_: Exception) {}
    }
}
