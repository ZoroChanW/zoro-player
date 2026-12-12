package com.zoro.player

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.media.AudioManager
import android.os.IBinder
import android.os.Handler
import android.os.Looper
import android.os.Parcel
import android.os.RemoteException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import android.os.PowerManager
import android.os.SystemClock

/** State shared between the WebView bridge and the service. */
object MediaState {
    @Volatile var title = ""
    @Volatile var artist = ""
    @Volatile var playing = false
    @Volatile var posMs = 0L
    @Volatile var durMs = 0L
    @Volatile var fav = false
    @Volatile var cover: Bitmap? = null
    @Volatile var service: MediaService? = null
    /** set by MainActivity: forwards a command ("play","pause","next","prev","seek:<ms>") to the web UI */
    @Volatile var dispatch: ((String) -> Unit)? = null
    /** command from a widget button pressed while the app was not running; the web UI picks it up once it has loaded */
    @Volatile var pending: String? = null

    /** play queue mirrored from the web UI (for native playback when the app is closed) */
    @Volatile var queue: List<QItem> = emptyList()
    @Volatile var qIndex = 0
    @Volatile var repeat = "off"
    /** true while the native player (not the web UI) owns playback */
    @Volatile var nativeMode = false
    @Volatile var posAt = 0L
    @Volatile var app: Context? = null
    @Volatile var activity: android.app.Activity? = null

    /** every command from the notification / lock screen / widgets goes through here (and is logged).
     *  Returns false if nothing could handle it (no web UI and no saved queue). */
    fun send(cmd: String): Boolean {
        val c = app
        if (nativeMode && c != null) { Diag.log("cmd $cmd -> native"); NativePlayer.handle(c, cmd); return true }
        val d = dispatch
        if (d != null) { Diag.log("cmd $cmd"); d(cmd); return true }
        if (c != null && NativePlayer.coldStart(c, cmd)) { Diag.log("cmd $cmd -> native cold start"); return true }
        Diag.log("cmd $cmd DROPPED: no activity/web view and no saved queue")
        return false
    }
}

class MediaService : Service() {
    private lateinit var session: MediaSession
    private var started = false
    /** true once started with startForegroundService (the notification is only shown from then on) */
    private var startedFg = false
    private val mainH = Handler(Looper.getMainLooper())
    private val binder by lazy { PlayerBinder(this) }
    private var ui: IBinder? = null
    private var uiDeath: IBinder.DeathRecipient? = null
    private var wakeLock: PowerManager.WakeLock? = null
    /** Keeps the CPU awake while music plays. (Audio focus is left to the WebView: requesting it here made the two fight and pause the music.) */
    private fun syncPlaying(playing: Boolean) {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            if (playing) {
                if (wakeLock == null) wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "zoro:playback").apply { setReferenceCounted(false) }
                if (wakeLock?.isHeld == false) wakeLock?.acquire()
            } else if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {}
    }

    private val actionReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            when (i?.action) {
                ACT_TOGGLE -> MediaState.send(if (MediaState.playing) "pause" else "play")
                ACT_NEXT -> MediaState.send("next")
                ACT_PREV -> MediaState.send("prev")
                ACT_FAV -> MediaState.send("fav")
                ACT_CLOSE -> MediaState.send("close")
                AudioManager.ACTION_AUDIO_BECOMING_NOISY -> if (MediaState.playing) MediaState.send("pause")   // headphones unplugged
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        Diag.init(this); MediaState.app = applicationContext; Diag.log("service onCreate")
        MediaState.service = this
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(NotificationChannel(CH, "Playback", NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
            })
        }
        session = MediaSession(this, "ZoroPlayer").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() { MediaState.send("play") }
                override fun onPause() { MediaState.send("pause") }
                override fun onSkipToNext() { MediaState.send("next") }
                override fun onSkipToPrevious() { MediaState.send("prev") }
                override fun onSeekTo(pos: Long) { MediaState.send("seek:$pos") }
                override fun onCustomAction(action: String, extras: android.os.Bundle?) {
                    if (action == ACT_FAV) MediaState.send("fav")
                    else if (action == ACT_CLOSE) MediaState.send("close")
                }
            })
            isActive = true
        }
        val f = IntentFilter().apply { addAction(ACT_TOGGLE); addAction(ACT_NEXT); addAction(ACT_PREV); addAction(ACT_FAV); addAction(ACT_CLOSE); addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY) }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(actionReceiver, f, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(actionReceiver, f)
    }

    fun post(r: () -> Unit) { mainH.post(r) }
    /** runs [r] on the main thread and waits for it (binder threads) */
    fun sync(r: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) { r(); return }
        val l = CountDownLatch(1)
        mainH.post { try { r() } catch (e: Exception) { Diag.log("service: $e") } finally { l.countDown() } }
        try { l.await(1500, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
    }

    // ---- the app (web UI) process ------------------------------------------------------------------------------
    fun attachUi(b: IBinder?) {
        detachUi()
        if (b == null) return
        ui = b
        val d = IBinder.DeathRecipient {
            post {
                if (ui === b) {
                    Diag.log("service: app process is gone (playing=${MediaState.playing}, queue=${MediaState.queue.size})")
                    detachUi(false)
                    NativePlayer.takeOver(this)
                }
            }
        }
        uiDeath = d
        try { b.linkToDeath(d, 0) } catch (e: Exception) { Diag.log("service: linkToDeath failed: $e") }
        MediaState.dispatch = { cmd ->
            val p = Parcel.obtain()
            try { p.writeString(cmd); b.transact(PIpc.DISPATCH, p, null, IBinder.FLAG_ONEWAY) } catch (e: RemoteException) { Diag.log("service: dispatch failed: $e") } finally { p.recycle() }
        }
        Diag.log("service: app attached")
    }

    fun detachUi(unlink: Boolean = true) {
        val b = ui; val d = uiDeath
        if (unlink && b != null && d != null) { try { b.unlinkToDeath(d, 0) } catch (_: Exception) {} }
        ui = null; uiDeath = null; MediaState.dispatch = null
    }

    fun onUpdate(t: String, a: String, pl: Boolean, pos: Long, dur: Long, fav: Boolean, cover: Int) {
        if (MediaState.nativeMode) return
        MediaState.title = t; MediaState.artist = a; MediaState.playing = pl
        MediaState.posMs = pos; MediaState.durMs = dur; MediaState.fav = fav; MediaState.posAt = System.currentTimeMillis()
        when (cover) {
            1 -> MediaState.cover = try { android.graphics.BitmapFactory.decodeFile(PIpc.coverFile(this).path) } catch (_: Exception) { null }
            2 -> MediaState.cover = null
        }
        refresh()
    }

    fun onQueue(index: Int, repeat: String) {
        if (MediaState.nativeMode) return
        QueueStore.reload(this, index, repeat)
    }

    fun onPos(p: Long) {
        if (MediaState.nativeMode) return
        MediaState.posMs = p; MediaState.posAt = System.currentTimeMillis()
    }

    fun ensureForeground() { startedFg = true; refresh() }

    /** ✕ from the web UI / shutdown request */
    fun stopAll() {
        NativePlayer.release()
        MediaState.playing = false
        shutdown()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startedFg = true
        val cmd = intent?.getStringExtra("cmd")
        var ok = true
        if (cmd != null) { MediaState.app = applicationContext; Diag.log("service: cmd $cmd from intent"); ok = MediaState.send(cmd) }
        refresh()
        if (!ok) shutdown()   // nothing to play and nobody to forward to
        return START_NOT_STICKY
    }

    private fun pi(action: String): PendingIntent =
        PendingIntent.getBroadcast(this, action.hashCode(), Intent(action).setPackage(packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun act(res: Int, label: String, action: String) =
        Notification.Action.Builder(Icon.createWithResource(this, res), label, pi(action)).build()

    /** Rebuilds the media session + notification from [MediaState]. */
    fun refresh() {
        val s = MediaState
        syncPlaying(s.playing)
        if (!startedFg) return
        session.setMetadata(MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, s.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, s.artist)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, s.durMs)
            .apply { s.cover?.let { putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it) } }
            .build())
        session.setPlaybackState(PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
                PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO)
            .setState(if (s.playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                (if (MediaState.nativeMode) NativePlayer.position() else s.posMs), if (s.playing) 1f else 0f, SystemClock.elapsedRealtime())
            .addCustomAction(PlaybackState.CustomAction.Builder(ACT_FAV, "Favorite", if (s.fav) R.drawable.ic_heart_on else R.drawable.ic_heart).build())
            .addCustomAction(PlaybackState.CustomAction.Builder(ACT_CLOSE, "Close", R.drawable.ic_close).build())
            .build())

        val open = PendingIntent.getActivity(this, 0,
            packageManager.getLaunchIntentForPackage(packageName)?.apply { flags = Intent.FLAG_ACTIVITY_SINGLE_TOP },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CH) else Notification.Builder(this))
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(s.title.ifEmpty { "Zoro Player" })
            .setContentText(s.artist)
            .setLargeIcon(s.cover)
            .setContentIntent(open)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(s.playing)
            .addAction(act(android.R.drawable.ic_media_previous, "Previous", ACT_PREV))
            .addAction(act(if (s.playing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                if (s.playing) "Pause" else "Play", ACT_TOGGLE))
            .addAction(act(android.R.drawable.ic_media_next, "Next", ACT_NEXT))
            .addAction(act(if (s.fav) R.drawable.ic_heart_on else R.drawable.ic_heart, "Favorite", ACT_FAV))
            .addAction(act(R.drawable.ic_close, "Close", ACT_CLOSE))
            .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(0, 1, 2))
            .build()

        try {
            // stay a foreground service even while paused: otherwise Android kills the app a few minutes after it leaves the screen
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            else startForeground(ID, n)
            started = true
        } catch (e: Exception) {
            // starting a foreground service from the background can be refused; the notification still updates
            Diag.log("service: startForeground refused: $e")
            getSystemService(NotificationManager::class.java).notify(ID, n)
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // the app was swiped away: if the web UI was still the one playing, hand the music to the native player (idempotent)
        Diag.log("service onTaskRemoved (playing=${MediaState.playing}, native=${MediaState.nativeMode}, queue=${MediaState.queue.size})")
        NativePlayer.takeOver(this)
    }

    /** ✕ pressed: remove the notification and stop the service */
    fun shutdown() {
        startedFg = false
        try { stopForeground(true) } catch (_: Exception) {}
        stopSelf()
    }
    override fun onBind(i: Intent?): IBinder? = binder

    override fun onDestroy() {
        Diag.log("service onDestroy")
        detachUi()
        NativePlayer.release()
        MediaState.service = null
        syncPlaying(false)
        try { unregisterReceiver(actionReceiver) } catch (_: Exception) {}
        session.release()
        super.onDestroy()
    }

    companion object {
        const val CH = "zoro_playback"
        const val ID = 4242
        const val ACT_TOGGLE = "com.zoro.player.TOGGLE"
        const val ACT_NEXT = "com.zoro.player.NEXT"
        const val ACT_PREV = "com.zoro.player.PREV"
        const val ACT_FAV = "com.zoro.player.FAV"
        const val ACT_CLOSE = "com.zoro.player.CLOSE"
    }
}
