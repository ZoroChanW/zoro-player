package com.zoro.player

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.widget.RemoteViews
import java.io.File

/** Home-screen widgets (small / medium / large). They show the last known playback state and send commands to the app. */
object WidgetUi {
    private const val PREFS = "zoro_widget"
    private fun coverFile(ctx: Context) = File(ctx.filesDir, "widget_cover.jpg")

    fun save(ctx: Context, title: String, artist: String, playing: Boolean, fav: Boolean, cover: ByteArray?) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("title", title).putString("artist", artist).putBoolean("playing", playing).putBoolean("fav", fav).apply()
        if (cover != null) { try { coverFile(ctx).writeBytes(cover) } catch (_: Exception) {} }
        refreshAll(ctx)
    }

    fun clearCover(ctx: Context) { try { coverFile(ctx).delete() } catch (_: Exception) {} }

    private val kinds = listOf(
        Triple(ZoroWidgetSmall::class.java, R.layout.widget_small, false),
        Triple(ZoroWidgetMedium::class.java, R.layout.widget_medium, true),
        Triple(ZoroWidgetLarge::class.java, R.layout.widget_large, true),
    )

    fun refreshAll(ctx: Context) {
        try {
            val m = AppWidgetManager.getInstance(ctx)
            for ((cls, layout, full) in kinds) {
                val ids = m.getAppWidgetIds(ComponentName(ctx, cls))
                if (ids.isNotEmpty()) render(ctx, m, ids, layout, full)
            }
        } catch (_: Exception) {}
    }

    private fun cmd(ctx: Context, name: String): PendingIntent =
        PendingIntent.getBroadcast(ctx, name.hashCode(),
            Intent(ctx, WidgetActionReceiver::class.java).putExtra("cmd", name),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    fun render(ctx: Context, m: AppWidgetManager, ids: IntArray, layout: Int, full: Boolean) {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val title = p.getString("title", "") ?: ""
        val artist = p.getString("artist", "") ?: ""
        val playing = p.getBoolean("playing", false)
        val fav = p.getBoolean("fav", false)
        val rv = RemoteViews(ctx.packageName, layout)
        rv.setTextViewText(R.id.w_title, if (title.isEmpty()) "Zoro Player" else title)
        rv.setTextViewText(R.id.w_artist, artist)
        rv.setTextViewText(R.id.w_play, if (playing) "[ || ]" else "[ > ]")
        rv.setOnClickPendingIntent(R.id.w_play, cmd(ctx, "toggle"))
        if (full) {
            rv.setTextViewText(R.id.w_fav, if (fav) "♥" else "♡")
            rv.setOnClickPendingIntent(R.id.w_prev, cmd(ctx, "prev"))
            rv.setOnClickPendingIntent(R.id.w_next, cmd(ctx, "next"))
            rv.setOnClickPendingIntent(R.id.w_fav, cmd(ctx, "fav"))
        }
        val bmp: Bitmap? = try {
            val f = coverFile(ctx)
            if (f.exists()) BitmapFactory.decodeFile(f.path) else null
        } catch (_: Exception) { null }
        if (bmp != null) rv.setImageViewBitmap(R.id.w_cover, bmp) else rv.setImageViewResource(R.id.w_cover, R.drawable.widget_cover_ph)
        val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
        if (open != null) {
            rv.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 7, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        }
        m.updateAppWidget(ids, rv)
    }
}

abstract class BaseWidget(private val layout: Int, private val full: Boolean) : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, m: AppWidgetManager, ids: IntArray) = WidgetUi.render(ctx, m, ids, layout, full)
    override fun onAppWidgetOptionsChanged(ctx: Context, m: AppWidgetManager, id: Int, o: android.os.Bundle?) =
        WidgetUi.render(ctx, m, intArrayOf(id), layout, full)
}
class ZoroWidgetSmall : BaseWidget(R.layout.widget_small, false)
class ZoroWidgetMedium : BaseWidget(R.layout.widget_medium, true)
class ZoroWidgetLarge : BaseWidget(R.layout.widget_large, true)

/** Buttons on the widgets. If the app is not running, open it instead (nothing can play without the web UI). */
class WidgetActionReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, i: Intent) {
        val c = i.getStringExtra("cmd") ?: return
        val d = MediaState.dispatch
        if (d != null) { d(c); return }
        try {
            ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
                it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                ctx.startActivity(it)
            }
        } catch (_: Exception) {}
    }
}
