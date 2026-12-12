package com.zoro.player

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Tiny key-value store kept in a JSON file. Unlike SharedPreferences it is safe to share between the app process and the
 * playback process (`:player`): every read looks at the file's stamp and reloads when the other process changed it.
 * The first time a store is opened, an old SharedPreferences file of the same name is imported.
 */
class FileKV private constructor(private val file: File, private val legacy: () -> Map<String, *>) {
    companion object {
        private val all = HashMap<String, FileKV>()
        @Synchronized fun of(c: Context, name: String): FileKV = all.getOrPut(name) {
            val app = c.applicationContext
            FileKV(File(app.filesDir, "$name.json")) { app.getSharedPreferences(name, Context.MODE_PRIVATE).all }
        }
    }

    private var cached: JSONObject? = null
    private var stamp = -1L
    private fun stampOf(): Long = if (file.exists()) file.lastModified() * 1000003L + file.length() else -2L

    @Synchronized private fun obj(): JSONObject {
        val st = stampOf()
        val c0 = cached
        if (c0 != null && st == stamp) return c0
        val o = JSONObject()
        var read = false
        if (st != -2L) {
            try { val j = JSONObject(file.readText()); val ks = j.keys(); while (ks.hasNext()) { val k = ks.next(); o.put(k, j.get(k)) }; read = true } catch (_: Exception) {}
        }
        if (!read && st == -2L) {
            try { for ((k, v) in legacy()) if (v != null) o.put(k, v) } catch (_: Exception) {}
        }
        cached = o; stamp = st
        return o
    }

    fun has(k: String): Boolean = obj().has(k)
    fun getString(k: String, d: String?): String? { val o = obj(); return if (o.has(k)) o.optString(k) else d }
    fun getInt(k: String, d: Int): Int = obj().optInt(k, d)
    fun getLong(k: String, d: Long): Long = obj().optLong(k, d)
    fun getBoolean(k: String, d: Boolean): Boolean = obj().optBoolean(k, d)

    fun edit(): Editor = Editor()

    inner class Editor {
        private val ops = ArrayList<Pair<String, Any?>>()
        fun putString(k: String, v: String?): Editor { ops.add(Pair(k, v)); return this }
        fun putInt(k: String, v: Int): Editor { ops.add(Pair(k, v)); return this }
        fun putLong(k: String, v: Long): Editor { ops.add(Pair(k, v)); return this }
        fun putBoolean(k: String, v: Boolean): Editor { ops.add(Pair(k, v)); return this }
        fun remove(k: String): Editor { ops.add(Pair(k, null)); return this }
        fun apply() { commit(ops) }
    }

    @Synchronized private fun commit(ops: List<Pair<String, Any?>>) {
        try {
            val cur = obj()
            val o = JSONObject()
            val ks = cur.keys(); while (ks.hasNext()) { val k = ks.next(); o.put(k, cur.get(k)) }
            for ((k, v) in ops) { if (v == null) o.remove(k) else o.put(k, v) }
            val tmp = File(file.path + ".tmp")
            tmp.writeText(o.toString())
            if (!tmp.renameTo(file)) { file.writeText(o.toString()) }
            cached = o; stamp = stampOf()
        } catch (e: Exception) { Diag.log("kv: write failed: $e") }
    }
}
