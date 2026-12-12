#!/usr/bin/env python3
"""Applies Zoro Player's customizations to the generated Android project (src-tauri/gen/android).
Run after `tauri android init`."""
import pathlib, re, sys

root = pathlib.Path('src-tauri/gen/android/app/src/main')

# 1) AndroidManifest: storage permissions
mf = root / 'AndroidManifest.xml'
s = mf.read_text()
perms = '''    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />
    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
'''
if 'ZoroWidgetPill' not in s:
    recv = ''.join(f'        <receiver android:name=".{n}" android:label="{l}" android:exported="true"><intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter><meta-data android:name="android.appwidget.provider" android:resource="@xml/{x}" /></receiver>\n'
                   for n, l, x in (('ZoroWidgetPill', 'Zoro Mini 4x1', 'widget_pill_info'), ('ZoroWidgetPill3', 'Zoro Mini 3x1', 'widget_pill3_info'), ('ZoroWidgetCard', 'Zoro Card', 'widget_card_info'), ('ZoroWidgetLyrics', 'Zoro Lyrics', 'widget_lyrics_info')))
    recv += '        <activity android:name=".WidgetCmdActivity" android:exported="false" android:theme="@android:style/Theme.NoDisplay" android:taskAffinity="" android:excludeFromRecents="true" android:noHistory="true" />\n'
    s = s.replace('</application>', recv + '    </application>', 1)
if 'KeeperService' not in s:
    s = s.replace('</application>', '        <service android:name=".KeeperService" android:process=":keeper" android:exported="false" android:foregroundServiceType="mediaPlayback" />\n    </application>', 1)
if 'MediaService' not in s:
    s = s.replace('</application>', '        <service android:name=".MediaService" android:exported="false" android:foregroundServiceType="mediaPlayback" />\n    </application>', 1)
if 'READ_MEDIA_AUDIO' not in s:
    s = re.sub(r'(<manifest[^>]*>\n)', lambda m: m.group(1) + perms, s, count=1)
# no cloud backup/restore of app data: a re-install must start clean (otherwise the old settings and the
# "setup done" flag come back and the first-run setup never shows)
if 'allowBackup' in s:
    s = re.sub(r'android:allowBackup="[^"]*"', 'android:allowBackup="false"', s)
else:
    s = s.replace('<application', '<application android:allowBackup="false"', 1)
s = re.sub(r'\s+android:(fullBackupContent|dataExtractionRules)="[^"]*"', '', s)
mf.write_text(s)

# 2) MainActivity: ask for audio permission at start
acts = list(root.rglob('MainActivity.kt'))
if not acts:
    sys.exit('MainActivity.kt not found')
act = acts[0]
pkg = re.search(r'^package\s+([\w.]+)', act.read_text(), re.M).group(1)
act.write_text(f'''package {pkg}

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.WebView

class MainActivity : TauriActivity() {{
  private var web: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {{
    super.onCreate(savedInstanceState)
    Diag.init(this); MediaState.app = applicationContext; MediaState.activity = this; Diag.log("activity onCreate")
    window.decorView.setBackgroundColor(android.graphics.Color.parseColor("#0a0a0a"))
    val perms = ArrayList<String>()
    perms.add(if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE)
    if (Build.VERSION.SDK_INT >= 33) perms.add(Manifest.permission.POST_NOTIFICATIONS)
    val need = perms.filter {{ checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }}
    // fresh install: the first-run setup explains and asks for these itself (ZoroNative.requestAudioPermission)
    if (!Setup.fresh(this) && need.isNotEmpty()) requestPermissions(need.toTypedArray(), 1)
  }}

  override fun onStart() {{ super.onStart(); Diag.log("activity onStart") }}
  override fun onResume() {{ super.onResume(); Diag.log("activity onResume") }}
  override fun onPause() {{ super.onPause(); Diag.log("activity onPause"); keepAlive() }}
  override fun onStop() {{ super.onStop(); Diag.log("activity onStop"); keepAlive(); if (MediaState.playing) KeeperService.start(this) }}

  override fun onDestroy() {{
    Diag.log("activity onDestroy (finishing=" + isFinishing + ", playing=" + MediaState.playing + ", native=" + MediaState.nativeMode + ", queue=" + MediaState.queue.size + ")")
    MediaState.dispatch = null
    if (MediaState.activity === this) MediaState.activity = null
    // the app was closed (swiped away / back) while music plays: keep it playing natively until ✕ is pressed
    if (isFinishing) NativePlayer.takeOver(this)
    super.onDestroy()
  }}

  /** While a track is loaded keep the web view running after the app leaves the screen, so lock-screen / notification
   *  buttons can still drive the audio (Chromium otherwise throttles or freezes a hidden page). */
  private fun keepAlive() {{
    if (MediaState.title.isEmpty()) return
    val w = web ?: return
    w.post {{
      try {{
        w.resumeTimers()
        w.onResume()
        w.dispatchWindowVisibilityChanged(android.view.View.VISIBLE)
      }} catch (_: Exception) {{}}
    }}
  }}

  override fun onWebViewCreate(webView: WebView) {{
    web = webView
    webView.settings.setSupportZoom(false); webView.settings.builtInZoomControls = false; webView.settings.displayZoomControls = false
    webView.settings.mediaPlaybackRequiresUserGesture = false   // lock-screen / notification "play" has no touch gesture
    if (Build.VERSION.SDK_INT >= 26) webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
    Diag.log("web view created")
    webView.addJavascriptInterface(ZoroBridge(this), "ZoroNative")
    MediaState.dispatch = {{ cmd ->
      runOnUiThread {{ web?.evaluateJavascript("window.__zpMedia && window.__zpMedia('" + cmd + "')", null) }}
    }}
  }}
}}
''')
# extra Kotlin sources (notification / media session / JS bridge)
import shutil
for f in pathlib.Path('android/kotlin').glob('*.kt'):
    t = f.read_text()
    f.parent  # keep sources in the repo with the default package; rewrite it to the app's package
    t = re.sub(r'^package\s+[\w.]+', 'package ' + pkg, t, count=1, flags=re.M)
    (act.parent / f.name).write_text(t)
# vector icons for the notification actions
import shutil
res = root / 'res' / 'drawable'
res.mkdir(parents=True, exist_ok=True)
for sub in ('drawable', 'layout', 'xml'):
    d = root / 'res' / sub
    d.mkdir(parents=True, exist_ok=True)
    for f in pathlib.Path('android/res/' + sub).glob('*.xml'):
        shutil.copy(f, d / f.name)
# launcher icon (legacy, round and adaptive foreground) + black adaptive background
for sub in [d.name for d in pathlib.Path('android/res').glob('mipmap-*')]:
    d = root / 'res' / sub
    d.mkdir(parents=True, exist_ok=True)
    for f in pathlib.Path('android/res/' + sub).glob('*.png'):
        shutil.copy(f, d / f.name)
(root / 'res' / 'values').mkdir(parents=True, exist_ok=True)
shutil.copy('android/res/values/ic_launcher_background.xml', root / 'res' / 'values' / 'ic_launcher_background.xml')
# dark status / navigation bar until the web UI sets the theme colour (day AND night themes)
items = ''.join(f'        <item name="{n}">#0a0a0a</item>\n' for n in (
    'android:statusBarColor', 'android:navigationBarColor', 'android:windowBackground', 'android:colorBackground',
    'colorPrimary', 'colorPrimaryDark', 'colorPrimaryContainer', 'colorSurface', 'colorSurfaceContainer'))
items += '        <item name="android:windowLightStatusBar">false</item>\n'
for st in (root / 'res').glob('values*/themes.xml'):
    t = st.read_text()
    if 'statusBarColor' not in t:
        t = t.replace('</style>', items + '    </style>', 1)
        st.write_text(t)
print('patched', mf, act)
