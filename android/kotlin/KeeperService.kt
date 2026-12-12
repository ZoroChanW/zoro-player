package com.zoro.player

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/**
 * EXPERIMENT: a foreground service in its own process (":keeper"). It only writes a heartbeat to the diagnostics log,
 * to find out whether a separate process survives the app being swiped away on this device. Stops itself after 2 minutes.
 */
class KeeperService : Service() {
    private val h = Handler(Looper.getMainLooper())
    private var n = 0
    private val beat = object : Runnable {
        override fun run() {
            Diag.log("keeper: alive #${++n}")
            if (n >= 60) { stopForeground(true); stopSelf(); return }
            h.postDelayed(this, 2000)
        }
    }

    override fun onCreate() {
        super.onCreate()
        Diag.init(this)
        Diag.log("keeper: onCreate")
        val nm = getSystemService(NotificationManager::class.java)
        val b = if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(NotificationChannel("zoro_keeper", "Background keeper (test)", NotificationManager.IMPORTANCE_MIN))
            Notification.Builder(this, "zoro_keeper")
        } else Notification.Builder(this)
        val note = b.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("Zoro Player keeper (test)").build()
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(4343, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) else startForeground(4343, note)
        } catch (e: Exception) { Diag.log("keeper: startForeground refused: $e") }
        h.post(beat)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_NOT_STICKY
    override fun onTaskRemoved(rootIntent: Intent?) { Diag.log("keeper: onTaskRemoved") }
    override fun onDestroy() { Diag.log("keeper: onDestroy"); h.removeCallbacks(beat); super.onDestroy() }
    override fun onBind(i: Intent?): IBinder? = null

    companion object {
        fun start(c: Context) {
            try {
                val i = Intent(c, KeeperService::class.java)
                if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i)
            } catch (e: Exception) { Diag.log("keeper: could not start: $e") }
        }
    }
}
