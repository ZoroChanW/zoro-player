//! Windows only: put a window on the desktop layer (above the wallpaper, below the
//! desktop icons) so it behaves like a real live wallpaper, and read the wallpaper path.
use std::ffi::c_void;
use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::{HWND, LPARAM, RECT};
use windows_sys::Win32::UI::WindowsAndMessaging::*;

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn child_of(parent: HWND, after: HWND, class: &str) -> HWND {
    let c = wide(class);
    FindWindowExW(parent, after, c.as_ptr(), null())
}

/// classic layout: the WorkerW that follows the top-level window hosting SHELLDLL_DefView
unsafe extern "system" fn enum_cb(top: HWND, lp: LPARAM) -> i32 {
    if !child_of(top, null_mut(), "SHELLDLL_DefView").is_null() {
        let out = lp as *mut HWND;
        *out = child_of(null_mut(), top, "WorkerW");
        return 0;
    }
    1
}

fn class_of(h: HWND) -> String {
    let mut b = [0u16; 64];
    let n = unsafe { GetClassNameW(h, b.as_mut_ptr(), 64) };
    String::from_utf16_lossy(&b[..n.max(0) as usize])
}

/// class names of the children of `h`, top of the z-order first
unsafe fn children(h: HWND) -> String {
    let mut out = Vec::new();
    let mut c = GetWindow(h, GW_CHILD);
    while !c.is_null() && out.len() < 12 {
        out.push(class_of(c));
        c = GetWindow(c, GW_HWNDNEXT);
    }
    out.join(">")
}

/// Re-parents `hwnd` onto the desktop. (x, y, w, h) are physical screen pixels.
/// Returns a short description of what happened (starts with "ok" on success).
pub fn attach(hwnd: isize, x: i32, y: i32, w: i32, h: i32) -> Result<String, String> {
    unsafe {
        let me = hwnd as HWND;
        let pm = wide("Progman");
        let progman = FindWindowW(pm.as_ptr(), null());
        if progman.is_null() {
            return Err("no Progman".into());
        }
        let mut res = 0usize;
        // ask Explorer to create the WorkerW wallpaper layer
        SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, SMTO_NORMAL, 1000, &mut res);
        SendMessageTimeoutW(progman, 0x052C, 0, 0, SMTO_NORMAL, 1000, &mut res);

        let defview = child_of(progman, null_mut(), "SHELLDLL_DefView");
        let mut layout = String::new();
        let (parent, after) = if !defview.is_null() {
            // newer Windows 11 layout: icons and wallpaper layer are both children of Progman
            layout = format!("progman[{}]", children(progman));
            (progman, defview)
        } else {
            let mut ww: HWND = null_mut();
            EnumWindows(Some(enum_cb), &mut ww as *mut HWND as LPARAM);
            if ww.is_null() {
                return Err("no WorkerW".into());
            }
            layout.push_str("workerw");
            (ww, HWND_TOP)
        };

        let old_style = GetWindowLongPtrW(me, GWL_STYLE);
        let old_ex = GetWindowLongPtrW(me, GWL_EXSTYLE);
        SetParent(me, parent);
        let st = old_style as u32;
        SetWindowLongPtrW(me, GWL_STYLE, ((st & !WS_POPUP) | WS_CHILD | WS_VISIBLE) as isize);
        SetWindowLongPtrW(me, GWL_EXSTYLE, ((old_ex as u32) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) as isize);

        let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        GetWindowRect(parent, &mut r);
        SetWindowPos(me, after, x - r.left, y - r.top, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED);
        if !defview.is_null() {
            // make sure the wallpaper layer is BELOW us (otherwise it would hide us)
            let mut c = GetWindow(progman, GW_CHILD);
            while !c.is_null() {
                if c != me && c != defview && class_of(c) == "WorkerW" {
                    SetWindowPos(c, me, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                }
                c = GetWindow(c, GW_HWNDNEXT);
            }
        }
        let ok = GetParent(me) == parent && IsWindowVisible(me) != 0;
        if !ok {
            // undo: back to a normal top-level window
            SetParent(me, null_mut());
            SetWindowLongPtrW(me, GWL_STYLE, old_style);
            SetWindowLongPtrW(me, GWL_EXSTYLE, old_ex);
            SetWindowPos(me, HWND_BOTTOM, x, y, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED);
            return Err(format!("not visible after attach ({layout})"));
        }
        Ok(format!("ok {layout} -> {}", children(progman)))
    }
}

/// Where our window should live right now: (parent, insert-after, parent_is_progman). No side effects.
unsafe fn layer() -> Option<(HWND, HWND, bool)> {
    let pm = wide("Progman");
    let progman = FindWindowW(pm.as_ptr(), null());
    if progman.is_null() {
        return None;
    }
    let defview = child_of(progman, null_mut(), "SHELLDLL_DefView");
    if !defview.is_null() {
        return Some((progman, defview, true));
    }
    let mut ww: HWND = null_mut();
    EnumWindows(Some(enum_cb), &mut ww as *mut HWND as LPARAM);
    if ww.is_null() { None } else { Some((ww, HWND_TOP, false)) }
}

/// Is `hwnd` still a visible child of the CURRENT desktop layer, with the wallpaper layer below it?
/// (Changing the wallpaper makes Explorer rebuild these windows; then we must hook up again.)
pub fn is_attached(hwnd: isize) -> bool {
    unsafe {
        let me = hwnd as HWND;
        let p = GetParent(me);
        if p.is_null() || IsWindow(p) == 0 || IsWindowVisible(me) == 0 {
            return false;
        }
        let Some((parent, _, prog)) = layer() else { return false };
        if parent != p {
            return false;
        }
        if prog {
            // any WorkerW above us in the z-order would hide us
            let mut c = GetWindow(p, GW_CHILD);
            while !c.is_null() && c != me {
                if class_of(c) == "WorkerW" {
                    return false;
                }
                c = GetWindow(c, GW_HWNDNEXT);
            }
        }
        true
    }
}

/// Changes whenever the user picks another wallpaper (path + size + modified time).
pub fn wallpaper_stamp() -> String {
    match wallpaper_path() {
        Some(p) => {
            let m = std::fs::metadata(&p).ok();
            let len = m.as_ref().map(|m| m.len()).unwrap_or(0);
            let t = m.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            format!("{p}|{len}|{t}")
        }
        None => String::new(),
    }
}

/// Path of the current desktop wallpaper picture (falls back to Windows' cached copy).
pub fn wallpaper_path() -> Option<String> {
    unsafe {
        let mut buf = [0u16; 520];
        let ok = SystemParametersInfoW(SPI_GETDESKWALLPAPER, 520, buf.as_mut_ptr() as *mut c_void, 0);
        let n = buf.iter().position(|&c| c == 0).unwrap_or(0);
        if ok != 0 && n > 0 {
            let p = String::from_utf16_lossy(&buf[..n]);
            if std::path::Path::new(&p).is_file() {
                return Some(p);
            }
        }
    }
    let ap = std::env::var("APPDATA").ok()?;
    let p = format!("{ap}\\Microsoft\\Windows\\Themes\\TranscodedWallpaper");
    std::path::Path::new(&p).is_file().then_some(p)
}
