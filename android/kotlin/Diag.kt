package com.zoro.player

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Tiny persistent event log (activity lifecycle, media commands, JS-side audio events) to debug background playback. */
object Diag {
    @Volatile private var file: File? = null
    private val fmt = SimpleDateFormat("MM-dd HH:mm:ss", Locale.US)

    fun init(c: Context) { if (file == null) file = File(c.filesDir, "diag.log") }

    @Synchronized fun log(msg: String) {
        try {
            val f = file ?: return
            if (f.length() > 90_000) f.writeText(f.readLines().takeLast(300).joinToString("\n") + "\n")
            f.appendText(fmt.format(Date()) + " [" + android.os.Process.myPid() + "] " + msg + "\n")
        } catch (_: Exception) {}
    }

    @Synchronized fun read(): String = try { file?.readText() ?: "" } catch (_: Exception) { "" }
    @Synchronized fun clear() { try { file?.writeText("") } catch (_: Exception) {} }
}
