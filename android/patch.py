#!/usr/bin/env python3
"""Applies Zoro Player's customizations to the generated Android project (src-tauri/gen/android).
Run after `tauri android init`."""
import pathlib, re, sys

root = pathlib.Path('src-tauri/gen/android/app/src/main')

# 1) AndroidManifest: storage permissions
mf = root / 'AndroidManifest.xml'
s = mf.read_text()
perms = '''    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
'''
if 'READ_MEDIA_AUDIO' not in s:
    s = re.sub(r'(<manifest[^>]*>\n)', lambda m: m.group(1) + perms, s, count=1)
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

class MainActivity : TauriActivity() {{
  override fun onCreate(savedInstanceState: Bundle?) {{
    super.onCreate(savedInstanceState)
    val perm = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO
               else Manifest.permission.READ_EXTERNAL_STORAGE
    if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) {{
      requestPermissions(arrayOf(perm), 1)
    }}
  }}
}}
''')
print('patched', mf, act)
