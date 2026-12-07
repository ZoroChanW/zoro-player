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

/// Re-parents `hwnd` onto the desktop. (x, y, w, h) are physical screen pixels.
pub fn attach(hwnd: isize, x: i32, y: i32, w: i32, h: i32) -> bool {
    unsafe {
        let me = hwnd as HWND;
        let pm = wide("Progman");
        let progman = FindWindowW(pm.as_ptr(), null());
        if progman.is_null() {
            return false;
        }
        let mut res = 0usize;
        // ask Explorer to create the WorkerW wallpaper layer
        SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, SMTO_NORMAL, 1000, &mut res);
        SendMessageTimeoutW(progman, 0x052C, 0, 0, SMTO_NORMAL, 1000, &mut res);

        let defview = child_of(progman, null_mut(), "SHELLDLL_DefView");
        let (parent, after) = if !defview.is_null() {
            // newer Windows 11 layout: icons and wallpaper layer are both children of Progman
            (progman, defview)
        } else {
            let mut ww: HWND = null_mut();
            EnumWindows(Some(enum_cb), &mut ww as *mut HWND as LPARAM);
            if ww.is_null() {
                return false;
            }
            (ww, HWND_TOP)
        };

        SetParent(me, parent);
        let st = GetWindowLongPtrW(me, GWL_STYLE) as u32;
        SetWindowLongPtrW(me, GWL_STYLE, ((st & !WS_POPUP) | WS_CHILD | WS_VISIBLE) as isize);
        let ex = GetWindowLongPtrW(me, GWL_EXSTYLE) as u32;
        SetWindowLongPtrW(me, GWL_EXSTYLE, (ex | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) as isize);

        let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        GetWindowRect(parent, &mut r);
        SetWindowPos(me, after, x - r.left, y - r.top, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED);
        GetParent(me) == parent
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
