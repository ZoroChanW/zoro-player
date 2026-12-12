package com.zoro.player

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.widget.RemoteViews
import java.io.File

/** Home-screen widgets: Mini pill (4x1), Card (4x2) and the 3-in-1 Lyrics widget (4x4). State lives in a small JSON file shared by both processes (FileKV). */
object WidgetUi {
    private const val PREFS = "zoro_widget"
    private fun prefs(c: Context) = FileKV.of(c, PREFS)
    private fun coverFile(c: Context) = File(c.filesDir, "widget_cover.jpg")

    // ---- state in -------------------------------------------------------------------------------------------
    fun save(c: Context, title: String, artist: String, playing: Boolean, fav: Boolean, posMs: Long, durMs: Long, cover: ByteArray?) {
        val e = prefs(c).edit().putString("title", title).putString("artist", artist).putBoolean("playing", playing)
            .putBoolean("fav", fav).putLong("pos", posMs).putLong("dur", durMs).putLong("posAt", System.currentTimeMillis())
        if (cover != null) {
            try { coverFile(c).writeBytes(cover) } catch (_: Exception) {}
            e.putInt("cc", dominant(cover))
        }
        e.apply(); refreshAll(c)
    }
    fun progress(c: Context, posMs: Long, durMs: Long, playing: Boolean) {
        prefs(c).edit().putLong("pos", posMs).putLong("dur", durMs).putBoolean("playing", playing).apply(); refreshAll(c)
    }
    fun lyric(c: Context, prev: String, cur: String, next: String) {
        prefs(c).edit().putString("lp", prev).putString("lc", cur).putString("ln", next).apply(); refreshAll(c)
    }
    fun style(c: Context, theme: String, opacity: Int) {
        prefs(c).edit().putString("theme", theme).putInt("opacity", opacity.coerceIn(20, 100)).apply(); refreshAll(c)
    }
    fun clearCover(c: Context) {
        try { coverFile(c).delete() } catch (_: Exception) {}
        prefs(c).edit().remove("cc").putString("lp", "").putString("lc", "").putString("ln", "").apply()
    }

    // ---- colours --------------------------------------------------------------------------------------------
    /** Saturation-weighted average colour of the cover. */
    private fun dominant(bytes: ByteArray): Int {
        return try {
            val o = BitmapFactory.Options().apply { inSampleSize = 4 }
            val b0 = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o) ?: return 0
            val b = Bitmap.createScaledBitmap(b0, 24, 24, true)
            var r = 0.0; var g = 0.0; var bl = 0.0; var w = 0.0
            val hsv = FloatArray(3)
            for (y in 0 until 24) for (x in 0 until 24) {
                val p = b.getPixel(x, y)
                Color.colorToHSV(p, hsv)
                val wt = (hsv[1] * hsv[2]) + 0.05
                r += Color.red(p) * wt; g += Color.green(p) * wt; bl += Color.blue(p) * wt; w += wt
            }
            Color.rgb((r / w).toInt(), (g / w).toInt(), (bl / w).toInt())
        } catch (_: Exception) { 0 }
    }
    private fun hsv(base: Int, s: Float?, v: Float): Int {
        val h = FloatArray(3); Color.colorToHSV(base, h)
        return Color.HSVToColor(floatArrayOf(h[0], s ?: h[1], v))
    }
    private fun mix(a: Int, b: Int, t: Float): Int = Color.rgb(
        (Color.red(a) * (1 - t) + Color.red(b) * t).toInt(),
        (Color.green(a) * (1 - t) + Color.green(b) * t).toInt(),
        (Color.blue(a) * (1 - t) + Color.blue(b) * t).toInt())

    private class Pal(val bg: Int, val fg: Int, val fg2: Int, val panel: Int, val btn: Int, val btnIcon: Int, val track: Int)
    private fun palette(c: Context): Pal {
        val p = prefs(c)
        val theme = p.getString("theme", "dark")
        val cc = p.getInt("cc", 0)
        return when {
            theme == "light" -> Pal(0xFFEEEEEE.toInt(), 0xFF111111.toInt(), 0xFF666666.toInt(), 0xFFDDDDDD.toInt(), 0xFF111111.toInt(), 0xFFEEEEEE.toInt(), 0xFFC4C4C4.toInt())
            theme == "cover" && cc != 0 -> {
                val h = FloatArray(3); Color.colorToHSV(cc, h)
                val bg = hsv(cc, minOf(h[1], 0.75f), 0.24f)
                val fg = 0xFFFFFFFF.toInt()
                Pal(bg, fg, mix(bg, fg, 0.62f), mix(bg, fg, 0.09f), hsv(cc, minOf(h[1], 0.45f), 0.96f), bg, mix(bg, fg, 0.22f))
            }
            else -> Pal(0xFF141414.toInt(), 0xFFEDEDED.toInt(), 0xFF9A9A9A.toInt(), 0xFF242424.toInt(), 0xFFEDEDED.toInt(), 0xFF141414.toInt(), 0xFF3A3A3A.toInt())
        }
    }

    // ---- bitmaps --------------------------------------------------------------------------------------------
    private fun rounded(src: Bitmap?, size: Int, fg: Int, bg: Int): Bitmap {
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val cv = Canvas(out); val rect = RectF(0f, 0f, size.toFloat(), size.toFloat()); val r = size * 0.16f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        if (src != null) {
            val s = Bitmap.createScaledBitmap(src, size, size, true)
            paint.shader = android.graphics.BitmapShader(s, android.graphics.Shader.TileMode.CLAMP, android.graphics.Shader.TileMode.CLAMP)
            cv.drawRoundRect(rect, r, r, paint)
        } else {
            paint.color = mix(bg, fg, 0.14f); cv.drawRoundRect(rect, r, r, paint)
            paint.color = mix(bg, fg, 0.5f); paint.textSize = size * 0.5f; paint.textAlign = Paint.Align.CENTER
            cv.drawText("♪", size / 2f, size * 0.66f, paint)
        }
        return out
    }
    private fun bar(frac: Float, on: Int, off: Int): Bitmap {
        val w = 600; val h = 12
        val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); val cv = Canvas(b)
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.color = off; cv.drawRoundRect(RectF(0f, 0f, w.toFloat(), h.toFloat()), h / 2f, h / 2f, p)
        val x = (w * frac.coerceIn(0f, 1f)).coerceAtLeast(if (frac > 0f) h.toFloat() else 0f)
        if (x > 0f) { p.color = on; cv.drawRoundRect(RectF(0f, 0f, x, h.toFloat()), h / 2f, h / 2f, p) }
        return b
    }
    private fun fmt(ms: Long): String { val s = (ms / 1000).coerceAtLeast(0); return "%d:%02d".format(s / 60, s % 60) }

    // ---- rendering ------------------------------------------------------------------------------------------
    private val kinds = listOf(
        Triple(ZoroWidgetPill::class.java, R.layout.widget_pill, 0),
        Triple(ZoroWidgetPill3::class.java, R.layout.widget_pill, 0),
        Triple(ZoroWidgetCard::class.java, R.layout.widget_card, 1),
        Triple(ZoroWidgetLyrics::class.java, R.layout.widget_lyrics, 2),
    )
    fun refreshAll(c: Context) {
        try {
            val m = AppWidgetManager.getInstance(c)
            for ((cls, layout, kind) in kinds) {
                val ids = m.getAppWidgetIds(ComponentName(c, cls))
                if (ids.isNotEmpty()) render(c, m, ids, layout, kind)
            }
        } catch (_: Exception) {}
    }

    private fun cmd(c: Context, name: String): PendingIntent =
        PendingIntent.getActivity(c, name.hashCode(),
            Intent(c, WidgetCmdActivity::class.java).putExtra("cmd", name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    fun render(c: Context, m: AppWidgetManager, ids: IntArray, layout: Int, kind: Int) {
        val p = prefs(c); val pal = palette(c)
        val title = p.getString("title", "") ?: ""; val artist = p.getString("artist", "") ?: ""
        val playing = p.getBoolean("playing", false); val fav = p.getBoolean("fav", false)
        val dur = p.getLong("dur", 0); var pos = p.getLong("pos", 0)
        val rv = RemoteViews(c.packageName, layout)
        // background (opaque colour + image alpha = widget opacity)
        rv.setInt(R.id.w_bg, "setColorFilter", pal.bg)
        rv.setInt(R.id.w_bg, "setImageAlpha", (p.getInt("opacity", 95) * 255 / 100))
        rv.setTextViewText(R.id.w_title, if (title.isEmpty()) "Zoro Player" else title)
        rv.setTextColor(R.id.w_title, pal.fg)
        rv.setTextViewText(R.id.w_artist, artist); rv.setTextColor(R.id.w_artist, pal.fg2)
        // cover
        val src: Bitmap? = try { val f = coverFile(c); if (f.exists()) BitmapFactory.decodeFile(f.path) else null } catch (_: Exception) { null }
        rv.setImageViewBitmap(R.id.w_cover, rounded(src, if (kind == 1) 240 else 160, pal.fg, pal.bg))
        // play button: circle button (card / lyrics) or the little overlay on the cover (pill)
        val icon = if (playing) R.drawable.ic_w_pause else R.drawable.ic_w_play
        rv.setImageViewResource(R.id.w_play_i, icon)
        if (kind == 0) { rv.setInt(R.id.w_play_bg, "setColorFilter", pal.btn); rv.setInt(R.id.w_play_i, "setColorFilter", pal.btnIcon) }
        else { rv.setInt(R.id.w_play_bg, "setColorFilter", pal.btn); rv.setInt(R.id.w_play_i, "setColorFilter", pal.btnIcon) }
        rv.setOnClickPendingIntent(R.id.w_play, cmd(c, "toggle"))
        rv.setInt(R.id.w_prev_i, "setColorFilter", pal.fg); rv.setOnClickPendingIntent(R.id.w_prev, cmd(c, "prev"))
        rv.setInt(R.id.w_next_i, "setColorFilter", pal.fg); rv.setOnClickPendingIntent(R.id.w_next, cmd(c, "next"))
        if (kind != 0) {
            rv.setImageViewResource(R.id.w_fav_i, if (fav) R.drawable.ic_w_heart_on else R.drawable.ic_w_heart)
            rv.setInt(R.id.w_fav_i, "setColorFilter", if (fav) pal.btn else pal.fg2)
            rv.setOnClickPendingIntent(R.id.w_fav, cmd(c, "fav"))
            if (playing) pos += (System.currentTimeMillis() - p.getLong("posAt", System.currentTimeMillis())).coerceIn(0, 4000)
            val frac = if (dur > 0) pos.toFloat() / dur else 0f
            rv.setImageViewBitmap(R.id.w_prog, bar(frac, pal.btn, pal.track))
        }
        if (kind == 2) {
            rv.setInt(R.id.w_panel, "setColorFilter", pal.panel)
            rv.setTextViewText(R.id.w_t_cur, fmt(pos)); rv.setTextColor(R.id.w_t_cur, pal.fg2)
            rv.setTextViewText(R.id.w_t_dur, fmt(dur)); rv.setTextColor(R.id.w_t_dur, pal.fg2)
            val cur = p.getString("lc", "") ?: ""
            rv.setTextViewText(R.id.w_ly_prev, p.getString("lp", "") ?: ""); rv.setTextColor(R.id.w_ly_prev, pal.fg2)
            rv.setTextViewText(R.id.w_ly_cur, if (cur.isEmpty()) "♪" else cur); rv.setTextColor(R.id.w_ly_cur, pal.fg)
            rv.setTextViewText(R.id.w_ly_next, p.getString("ln", "") ?: ""); rv.setTextColor(R.id.w_ly_next, pal.fg2)
        }
        val open = c.packageManager.getLaunchIntentForPackage(c.packageName)
        if (open != null) rv.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(c, 7, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        m.updateAppWidget(ids, rv)
    }
}

abstract class BaseWidget(private val layout: Int, private val kind: Int) : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = WidgetUi.render(c, m, ids, layout, kind)
    override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: android.os.Bundle?) =
        WidgetUi.render(c, m, intArrayOf(id), layout, kind)
}
class ZoroWidgetPill : BaseWidget(R.layout.widget_pill, 0)
class ZoroWidgetPill3 : BaseWidget(R.layout.widget_pill, 0)
class ZoroWidgetCard : BaseWidget(R.layout.widget_card, 1)
class ZoroWidgetLyrics : BaseWidget(R.layout.widget_lyrics, 2)

/** Invisible activity behind every widget button. App running → forward the command; otherwise remember it and start the app,
 *  which executes it as soon as the library has loaded (a widget click is allowed to start an activity, a broadcast receiver is not). */
class WidgetCmdActivity : android.app.Activity() {
    override fun onCreate(b: android.os.Bundle?) {
        super.onCreate(b)
        val c = intent.getStringExtra("cmd")
        if (c != null) {
            MediaState.app = applicationContext
            val live = MediaState.dispatch != null
            if (live || QueueStore.hasQueue(this)) {
                // the playback process decides: web UI alive -> forwarded, otherwise native playback from the saved queue
                try {
                    val i = Intent(this, MediaService::class.java).putExtra("cmd", c)
                    if (android.os.Build.VERSION.SDK_INT >= 26) startForegroundService(i) else startService(i)
                } catch (e: Exception) { Diag.log("widget: could not reach the player: $e") }
            } else {
                MediaState.pending = c
                try {
                    packageManager.getLaunchIntentForPackage(packageName)?.let {
                        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(it)
                    }
                } catch (_: Exception) {}
            }
        }
        finish()
        overridePendingTransition(0, 0)
    }
}
