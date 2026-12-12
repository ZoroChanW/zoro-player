package com.zoro.player

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.os.Parcel
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The playback service (notification, media session, native player) lives in its own process (":player") so that it can
 * survive when the system kills the app process after the app was swiped away. These are the calls between the two.
 */
object PIpc {
    // app -> player
    const val REGISTER = 1   // binder of the app's side (for commands from the notification / widgets)
    const val DETACH = 2
    const val UPDATE = 3     // title, artist, playing, pos, dur, fav, coverMode
    const val QUEUE = 4      // index, repeat (the items are in QueueStore's file)
    const val POS = 5
    const val RELEASE = 6    // sync: stop the native player, the web UI takes over
    const val STOP = 7       // sync: stop everything (✕ / shutdown)
    const val TAKEOVER = 8   // the app window is gone: carry on natively
    // player -> app
    const val DISPATCH = 100 // a command string for the web UI

    fun coverFile(c: Context) = File(c.filesDir, "cur_cover.bin")
}

/** App-process side of the link. */
object PlayerLink {
    @Volatile private var binder: IBinder? = null
    private var app: Context? = null
    private var bound = false
    @Volatile private var fgReq = false
    @Volatile private var latch = CountDownLatch(1)
    private val latest = LinkedHashMap<Int, (Parcel) -> Unit>()

    /** commands from the notification / lock screen / widgets, to the web UI */
    private val client = object : Binder() {
        override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
            if (code == PIpc.DISPATCH) {
                val cmd = data.readString() ?: return true
                Diag.log("cmd $cmd (from player process)")
                MediaState.dispatch?.invoke(cmd)
                return true
            }
            return super.onTransact(code, data, reply, flags)
        }
    }

    private val conn = object : ServiceConnection {
        override fun onServiceConnected(n: ComponentName?, b: IBinder?) {
            binder = b
            Diag.log("link: connected to the player process")
            xact(PIpc.REGISTER, false) { it.writeStrongBinder(client) }
            val all = synchronized(latest) { latest.entries.map { it.key to it.value } }
            for ((code, w) in all) xact(code, false, w)
            latch.countDown()
        }
        override fun onServiceDisconnected(n: ComponentName?) {
            Diag.log("link: player process disconnected")
            binder = null; fgReq = false; latch = CountDownLatch(1)
        }
    }

    private fun xact(code: Int, sync: Boolean, w: ((Parcel) -> Unit)?): Boolean {
        val b = binder ?: return false
        val d = Parcel.obtain(); val r = if (sync) Parcel.obtain() else null
        return try {
            w?.invoke(d)
            b.transact(code, d, r, if (sync) 0 else IBinder.FLAG_ONEWAY)
            true
        } catch (e: Exception) { Diag.log("link: call $code failed: $e"); false }
        finally { d.recycle(); r?.recycle() }
    }

    fun bind(c: Context) {
        val a = c.applicationContext
        app = a
        if (bound) return
        latch = CountDownLatch(1)
        bound = try { a.bindService(Intent(a, MediaService::class.java), conn, Context.BIND_AUTO_CREATE) } catch (e: Exception) { Diag.log("link: bind failed: $e"); false }
    }

    fun unbind() {
        if (!bound) return
        xact(PIpc.DETACH, false, null)
        try { app?.unbindService(conn) } catch (_: Exception) {}
        bound = false; binder = null
    }

    private fun send(code: Int, w: (Parcel) -> Unit) {
        synchronized(latest) { latest[code] = w }
        xact(code, false, w)
    }

    /** [coverMode]: 0 unchanged, 1 new cover (in [PIpc.coverFile]), 2 no cover */
    fun update(c: Context, title: String, artist: String, playing: Boolean, posMs: Long, durMs: Long, fav: Boolean, coverMode: Int) {
        app = c.applicationContext
        send(PIpc.UPDATE) { p ->
            p.writeString(title); p.writeString(artist); p.writeInt(if (playing) 1 else 0)
            p.writeLong(posMs); p.writeLong(durMs); p.writeInt(if (fav) 1 else 0); p.writeInt(coverMode)
        }
        if (playing && !fgReq) {
            fgReq = true
            try {
                val i = Intent(c, MediaService::class.java)
                if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i)
            } catch (e: Exception) { fgReq = false; Diag.log("link: could not start the service: $e") }
        }
    }

    fun pos(posMs: Long) = send(PIpc.POS) { it.writeLong(posMs) }
    fun queue(index: Int, repeat: String) = send(PIpc.QUEUE) { it.writeInt(index); it.writeString(repeat) }
    fun takeOver() { xact(PIpc.TAKEOVER, false, null) }

    private fun callSync(code: Int): Boolean {
        if (binder == null) { try { latch.await(1500, TimeUnit.MILLISECONDS) } catch (_: Exception) {} }
        return xact(code, true, null)
    }

    /** the web UI takes playback back from the native player */
    fun release() {
        callSync(PIpc.RELEASE)
        try { app?.let { File(it.filesDir, "native.json").delete() } } catch (_: Exception) {}
    }

    fun stop() {
        callSync(PIpc.STOP)
        fgReq = false
        try { app?.let { it.stopService(Intent(it, MediaService::class.java)) } } catch (_: Exception) {}
    }

    /** {"path","pos","playing"} while the native player is playing (written by the player process), else "" */
    fun nativeState(c: Context): String {
        return try {
            val f = File(c.filesDir, "native.json")
            if (!f.exists()) return ""
            val o = org.json.JSONObject(f.readText())
            if (System.currentTimeMillis() - o.optLong("ts") > 4000) return ""
            o.toString()
        } catch (_: Exception) { "" }
    }

    fun nativeActive(c: Context) = nativeState(c).isNotEmpty()
}

/** Player-process side: what the app process may ask for. Everything runs on the service's main thread. */
class PlayerBinder(private val svc: MediaService) : Binder() {
    override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
        when (code) {
            PIpc.REGISTER -> { val b = data.readStrongBinder(); svc.post { svc.attachUi(b) } }
            PIpc.DETACH -> svc.post { svc.detachUi() }
            PIpc.UPDATE -> {
                val t = data.readString() ?: ""; val a = data.readString() ?: ""; val pl = data.readInt() == 1
                val pos = data.readLong(); val dur = data.readLong(); val fav = data.readInt() == 1; val cm = data.readInt()
                svc.post { svc.onUpdate(t, a, pl, pos, dur, fav, cm) }
            }
            PIpc.QUEUE -> { val i = data.readInt(); val r = data.readString() ?: "off"; svc.post { svc.onQueue(i, r) } }
            PIpc.POS -> { val p = data.readLong(); svc.post { svc.onPos(p) } }
            PIpc.RELEASE -> svc.sync { if (MediaState.nativeMode) Diag.log("native: released to the web UI"); NativePlayer.release() }
            PIpc.STOP -> svc.sync { svc.stopAll() }
            PIpc.TAKEOVER -> svc.post { svc.detachUi(); NativePlayer.takeOver(svc) }
            else -> return super.onTransact(code, data, reply, flags)
        }
        reply?.writeNoException()
        return true
    }
}
