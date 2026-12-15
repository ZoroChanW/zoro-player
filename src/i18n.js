/* Zoro Player — i18n (fa / en). Persian source strings are the keys.
   T(key, vars)  -> translated string for JS-built text ({x} placeholders)
   DOM translator -> static markup / any text node or title|placeholder|data-title attribute whose text is a key.
   Mark a subtree with data-no-i18n to leave it untouched (user data: titles, paths, names). */
(() => {
'use strict';
const norm = s => String(s).replace(/[‌‏‎]/g, '').replace(/\s+/g, ' ').trim();
const EN_RAW = {
  'ذخیره شد: {p}': 'Saved: {p}',
  'ذخیره نشد': 'Could not save',
  'این فایل پشتیبان معتبر نیست': 'This is not a valid backup file',
  'این فایل، پشتیبان تنظیمات نیست': 'This file is not a settings backup',
  'این فایل، پشتیبان پلی‌لیست‌ها نیست': 'This file is not a playlists backup',
  'تنظیمات بازیابی شد؛ برنامه دوباره بارگذاری می‌شه…': 'Settings restored; reloading…',
  'پلی‌لیست‌ها بازیابی شد ({n})': 'Playlists restored ({n})',
  'بعد از تموم شدن آهنگ فعلی متوقف می‌شه': 'Will stop after the current track',
  'تا {n} دقیقهٔ دیگه متوقف می‌شه': 'Will stop in {n} min',
  'تایمر خواب: پخش متوقف شد': 'Sleep timer: playback stopped',
  'تایمر خواب فعال شد': 'Sleep timer on',
  'پشتیبان‌گیری': 'Backup',
  'تنظیمات (ظاهر، پخش، اکولایزر، ویجت‌ها…)': 'Settings (look, playback, equalizer, widgets…)',
  'ذخیرهٔ فایل پشتیبان': 'Save backup file',
  'بازیابی از فایل': 'Restore from file',
  'پلی‌لیست‌ها، علاقه‌مندی‌ها، امتیازها و آمار پخش': 'Playlists, favourites, ratings and play stats',
  'بازیابی پلی‌لیست‌ها با موارد فعلی ادغام می‌شه (چیزی پاک نمی‌شه). مسیر آهنگ‌ها تو پلی‌لیست‌ها ذخیره می‌شه، پس بین دو دستگاه فقط وقتی کار می‌کنه که مسیر فایل‌ها یکی باشه.': 'Restoring playlists merges with what you have (nothing is deleted). Playlists store file paths, so moving between devices only works when the paths match.',
  'تایمر خواب': 'Sleep timer',
  'پخش رو خودکار متوقف کن': 'Stop playback automatically',
  '۱۵ دقیقه': '15 min',
  '۳۰ دقیقه': '30 min',
  '۴۵': '45',
  '۶۰': '60',
  '۹۰': '90',
  'آخر آهنگ': 'End of track',
  'خروجی M3U…': 'Export M3U…',
  'ورود از M3U': 'Import M3U',
  'این پلی‌لیست آهنگی نداره': 'This playlist has no tracks',
  'فایل M3U خالیه': 'The M3U file is empty',
  'هیچ‌کدوم از آهنگ‌های این فایل تو کتابخونه پیدا نشد': 'None of this file\'s tracks were found in your library',
  '«{name}» ساخته شد: {n} آهنگ ({m} تا پیدا نشد)': '“{name}” created: {n} tracks ({m} not found)',
  '«{name}» ساخته شد: {n} آهنگ': '“{name}” created: {n} tracks',
  'پلی‌لیست واردشده': 'Imported playlist',

  'نشستن روی لایهٔ دسکتاپ (پشت آیکون‌ها)؛ اگه چیزی نمایش داده نشد خاموشش کن': 'Sit on the desktop layer (behind icons); turn off if nothing shows',
  'حالت‌های آماده': 'Presets',
  'مانیتور': 'Monitor',
  'نوع': 'Type',
  'والپیپر خودم': 'My wallpaper',
  'کاور آهنگ': 'Track cover',
  'شفق': 'Aurora',
  'تک‌رنگ': 'Solid colour',
  'شفاف': 'Transparent',
  'رنگ اول': 'First colour',
  'رنگ دوم': 'Second colour',
  'زاویهٔ گرادیان': 'Gradient angle',
  'تیرگی': 'Darkening',
  'محو کردن تصویر': 'Blur image',
  'حالت نمایش': 'Display mode',
  'چیدمان': 'Layout',
  'خطوط دور خط فعلی': 'Lines around current',
  'فقط خط فعلی': 'Current line only',
  'اسکرول (مثل اپل)': 'Scroll (Apple-style)',
  'تعداد خط دور و بر': 'Lines around',
  'پر شدن تدریجی خط (کارائوکه)': 'Gradual line fill (karaoke)',
  'انیمیشن تغییر خط': 'Line change animation',
  'بالا‌آمدن': 'Rise',
  'بالاآمدن': 'Rise',
  'محو': 'Fade',
  'زوم': 'Zoom',
  'لغزش': 'Slide',
  'بدون': 'None',
  'اندازهٔ خط‌های دور و بر': 'Surrounding line size',
  'قلم': 'Font',
  'ضخامت': 'Weight',
  'نازک': 'Light',
  'ضخیم': 'Bold',
  'فاصلهٔ خطوط': 'Line spacing',
  'حروف بزرگ (انگلیسی)': 'Uppercase (Latin)',
  'حاشیه از لبه‌ها': 'Edge padding',
  'رنگ و افکت': 'Colour & effects',
  'رنگ متن': 'Text colour',
  'سفید': 'White',
  'رنگ تم': 'Theme colour',
  'دلخواه': 'Custom',
  'گرادیان تم': 'Theme gradient',
  'رنگ دلخواه': 'Custom colour',
  'سایه': 'Shadow',
  'شفافیتِ خط‌های دور و بر': 'Surrounding line opacity',
  'تاری خط‌های دور و بر': 'Surrounding line blur',
  'شفافیت کل متن': 'Overall text opacity',
  'موارد اضافه': 'Extras',
  'نام آهنگ و خواننده': 'Title & artist',
  'نمایش کاور': 'Show cover',
  'اندازهٔ کاور': 'Cover size',
  'نوار پیشرفت آهنگ': 'Track progress bar',
  'ویژوالایزر پایین صفحه': 'Visualizer at the bottom',
  'وقتی پخش متوقفه، محو بشه': 'Fade out while paused',
  'روی لایهٔ دسکتاپ (پشت آیکون‌ها) قرار گرفت ✓': 'Placed on the desktop layer (behind the icons) ✓',
  'نتونست روی لایهٔ دسکتاپ بشینه؛ به‌صورت شفاف و زیر پنجره‌ها نمایش داده می‌شه (پس‌زمینه‌ها فقط وقتی کار می‌کنن که روی دسکتاپ بنشینه)': 'Could not attach to the desktop layer; shown transparent below other windows (backgrounds only work when attached to the desktop)',

  /* titlebar / window */
  'کتابخانه': 'Library', 'ویجت': 'Widget', 'اکولایزر': 'Equalizer', 'ظاهر': 'Appearance',
  'کتابخانه (L)': 'Library (L)', 'ویجت دسکتاپ': 'Desktop widget', 'اکولایزر (E)': 'Equalizer (E)', 'ظاهر و شخصی‌سازی': 'Appearance & customization',
  'کوچک‌کردن': 'Minimize', 'بزرگ‌کردن': 'Maximize', 'بستن': 'Close', 'زبان': 'Language',
  /* left panel */
  'آهنگ‌ها': 'Tracks', 'پلی‌لیست': 'Playlists', 'پوشه‌ها': 'Folders',
  'جستجوی آهنگ، هنرمند، آلبوم…': 'Search title, artist, album…', 'مرتب‌سازی': 'Sort',
  'حالت ویرایش — یه بخش رو لمس کن': 'Edit mode — touch a part',
  'گزینه‌های بیشتر': 'More options',
  'کمتر': 'Less',
  'توسعه‌دهنده': 'Developer',
  'به‌روزرسانی رابط (UI)': 'Interface (UI) updates',
  'بررسی و به‌روزرسانی UI': 'Check & update UI',
  'اعمال الان (راه‌اندازی مجدد UI)': 'Apply now (reload UI)',
  'بررسی خودکار UI': 'Check UI automatically',
  'برگشت به UI داخلی برنامه': 'Back to the built-in UI',
  'در حال اجرا': 'Running',
  'UI داخلی برنامه': 'Built-in UI',
  'کانال': 'Channel',
  'آماده برای اجرا': 'Ready to run',
  'UI داخلی برمی‌گرده — برنامه رو دوباره باز کن': 'Going back to the built-in UI…',
  'در حال بررسی…': 'Checking…',
  'UI به‌روزه — چیز جدیدی نیست': 'UI is up to date',
  'UI جدید دانلود شد': 'New UI downloaded — tap Apply now',
  'جا برای ذخیره نبود': 'No room to store it',
  'رابط برنامه به‌روز شد — در حال اعمال…': 'Interface updated — applying…',
  'رابط برنامه به‌روز شد': 'Interface updated',
  '«{name}» حذف شد': '“{name}” deleted',
  'برای حذف، نگه‌دار': 'long-press to delete',
  'حذف پیش‌تنظیم': 'Delete preset',
  'پیش‌تنظیم «{name}» حذف بشه؟': 'Delete the preset “{name}”?',
  'حذف فایل از گوشی': 'Delete file from device',
  'فایل «{name}» برای همیشه حذف بشه؟ این کار برگشت‌پذیر نیست.': 'Permanently delete “{name}”? This can’t be undone.',
  '{n} فایل برای همیشه حذف بشن؟ این کار برگشت‌پذیر نیست.': 'Permanently delete {n} files? This can’t be undone.',
  'حذف دائمی': 'Delete permanently',
  '{n} فایل حذف شد': '{n} files deleted',
  'فایل حذف شد': 'File deleted',
  'حذف فایل‌ها از گوشی ({n})': 'Delete files from device ({n})',
  'صف خالیه. یه آهنگ پخش کن یا روی آهنگ نگه‌دار و «افزودن به صف» رو بزن.': 'The queue is empty. Play a song, or long-press one and choose “Add to queue”.',
  'هنوز پلی‌لیستی نساختی. روی هر آهنگ نگه‌دار و «افزودن به پلی‌لیست» رو بزن، یا چند آهنگ رو با هم انتخاب کن.': 'No playlists yet. Long-press a song and choose “Add to playlist”, or select several songs at once.',
  'همهٔ پوشه‌های گوشی برای آهنگ بررسی می‌شن. با لمس یه پوشه آهنگ‌هاش رو ببین، با نگه‌داشتنش گزینه‌ها میاد. فرمت‌ها: MP3، FLAC، WAV، OGG، Opus، M4A، AAC.': 'Every folder on the phone is checked for music. Tap a folder to see its songs, long-press it for options. Formats: MP3, FLAC, WAV, OGG, Opus, M4A, AAC.',
  'حمایت از Zoro Player': 'Support Zoro Player',
  'Zoro Player رایگان و بدون تبلیغه. اگه دوستش داری، می‌تونی از توسعه‌ش حمایت کنی (کاملاً اختیاری).': 'Zoro Player is free and ad-free. If you like it, you can support its development (totally optional).',
  'حمایت مالی ♥': 'Donate ♥',
  'از Zoro Player راضی‌ای؟ می‌تونی حمایتش کنی ♥': 'Enjoying Zoro Player? You can support it ♥',
  'حمایت': 'Support',
  'افزودن لینک': 'Add link',
  'افزودن لینک آهنگ': 'Add a track link',
  'لینک مستقیم فایل (.mp3 …) یا لینک آهنگ از SoundCloud، Spotify، YouTube و بقیهٔ سایت‌ها. می‌تونی چند تا لینک رو هر کدوم تو یه خط بذاری.': 'A direct file link (.mp3 …) or a track link from SoundCloud, Spotify, YouTube or any other site. You can paste several, one per line.',
  'یه لینک وارد کن': 'Enter a link',
  'در حال خوندن اطلاعات لینک {i}/{n}…': 'Reading link info {i}/{n}…',
  '{n} لینک اضافه شد': '{n} link(s) added',
  'این لینک توی برنامهٔ خودش باز شد': 'Opened in its own app / browser',
  'باز کردن لینک': 'Open link',
  'کپی لینک': 'Copy link',
  'لینک کپی شد': 'Link copied',
  'لغو': 'Cancel',
  'افزودن': 'Add',
  'اکسپلور آنلاین': 'Online Explore',
  'اشتراک‌گذاری آنلاین…': 'Share online…',
  'اشتراک‌گذاری آنلاین': 'Share online',
  'اشتراک‌گذاری': 'Share',
  'حذف از آنلاین': 'Remove from online',
  'نام': 'Name',
  'نام نمایشی شما (اختیاری)': 'Your display name (optional)',
  'فقط لینک‌ها و اسم آهنگ‌ها آپلود می‌شه، نه خود فایل‌ها.': 'Only links and track names are uploaded, never the files.',
  'عمومی (توی اکسپلور دیده بشه)؛ اگه خاموش باشه فقط با کد باز می‌شه': 'Public (listed in Explore). If off, it only opens with the code.',
  'ورود با کد': 'Enter a code',
  'جستجوی پلی‌لیست‌های عمومی…': 'Search public playlists…',
  'اشتراک‌های من': 'My shares',
  'کپی کد': 'Copy code',
  'خصوصی': 'Private',
  'ذخیره در پلی‌لیست‌های من': 'Save to my playlists',
  'گزارش': 'Report',
  'گزارش ثبت شد': 'Report sent',
  'کد کپی شد': 'Code copied',
  'در حال بارگذاری…': 'Loading…',
  'چیزی پیدا نشد': 'Nothing found',
  'سرور آنلاین هنوز تنظیم نشده': 'The online server is not set up yet',
  'پلی‌لیستی با این کد پیدا نشد': 'No playlist with this code',
  'این پلی‌لیست حذف شده': 'This playlist was removed',
  'در حال ارسال…': 'Sending…',
  'از آنلاین حذف شد': 'Removed from online',
  'کد اشتراک': 'Share code',
  'پخش ممکن نشد': 'Could not play',
  'همین الان': 'just now',
  '{n} ساعت پیش': '{n}h ago',
  '{n} روز پیش': '{n}d ago',
  'تمام': 'Done',
  'نوشته‌ها': 'Text',
  'ویژوالایزر': 'Visualizer',
  'نوار پیشرفت': 'Progress bar',
  'دکمه‌ها': 'Buttons',
  'پس‌زمینه و رنگ': 'Background & color',
  'شکل کاور': 'Cover shape',
  'سبک ویژوالایزر': 'Visualizer style',
  'رنگ ویژوالایزر': 'Visualizer color',
  'تعداد میله‌ها': 'Bar count',
  'پوسته‌های آماده': 'Themes',
  'ترتیب پوشه': 'Folder order', 'عنوان': 'Title', 'هنرمند': 'Artist', 'مدت': 'Duration', 'جدیدترین اضافه‌شده': 'Recently added', 'آلبوم': 'Album',
  'هنوز آهنگی اضافه نشده': 'No tracks yet',
  'پوشهٔ آهنگ‌هات رو انتخاب کن تا همهٔ آهنگ‌های داخلش، با زیرپوشه‌ها، اضافه بشن.': 'Pick your music folder and every track inside it, subfolders included, will be added.',
  'افزودن پوشه': 'Add folder', 'افزودن فایل': 'Add files', 'اسکن مجدد': 'Rescan',
  'در حال اسکن آهنگ‌ها…': 'Scanning tracks…',
  '+ پلی‌لیست جدید': '+ New playlist',
  'هنوز پلی‌لیستی نساختی. روی هر آهنگ راست‌کلیک کن و «افزودن به پلی‌لیست» رو بزن، یا از بخش کتابخانه چند آهنگ رو با هم انتخاب کن.': 'No playlists yet. Right-click any track and choose “Add to playlist”, or select several tracks in the Library.',
  'می‌تونی پوشه یا فایل رو از اکسپلورر بکشی و روی پنجره رها کنی. روی هر پوشه راست‌کلیک کن تا گزینه‌هاش رو ببینی. فرمت‌های پشتیبانی‌شده: MP3، FLAC، WAV، OGG، Opus، M4A، AAC.': 'Drag folders or files from Explorer onto the window. Right-click a folder for more options. Supported: MP3, FLAC, WAV, OGG, Opus, M4A, AAC.',
  'در حال پخش': 'Now playing', 'آمادهٔ پخش': 'Ready to play', 'یه پوشه اضافه کن و از آهنگ‌هات لذت ببر': 'Add a folder and enjoy your music', 'هنرمند نامشخص': 'Unknown artist',
  'پوشه یا آهنگ‌ها رو اینجا رها کن': 'Drop folders or tracks here',
  /* eq */
  'فعال': 'On', 'محافظ صدا (جلوگیری از اعوجاج)': 'Limiter (prevents distortion)', 'نام پیش‌تنظیم من…': 'My preset name…',
  'ذخیره': 'Save', 'بازنشانی': 'Reset', 'پری‌امپ': 'Preamp',
  'فلت': 'Flat', 'بیس قوی': 'Bass boost', 'تربل': 'Treble', 'ووکال': 'Vocal', 'راک': 'Rock', 'پاپ': 'Pop', 'جاز': 'Jazz', 'کلاسیک': 'Classical', 'الکترونیک': 'Electronic', 'هیپ‌هاپ': 'Hip-hop', 'کم‌کردن بیس': 'Bass reduce',
  /* appearance */
  'پوسته‌های آماده': 'Presets', 'پس‌زمینه': 'Background', 'کاور محو': 'Blurred cover', 'شفق متحرک': 'Aurora', 'تصویر دلخواه': 'Custom image', 'گرادیان': 'Gradient', 'رنگ ساده': 'Solid',
  'میزان محوشدن': 'Blur', 'روشنایی': 'Brightness', 'تصویر پس‌زمینه': 'Background image', 'انتخاب تصویر…': 'Choose image…', 'حذف': 'Remove',
  'رنگ‌های گرادیان': 'Gradient colors', 'زاویه': 'Angle', 'رنگ': 'Color', 'کاور و پس‌زمینه سیاه‌وسفید': 'Grayscale cover & background', 'تیرگی حاشیه‌ها': 'Vignette',
  'رنگ تأکیدی': 'Accent color', 'رنگ از کاور': 'From cover', 'انتخاب دستی': 'Manual',
  'شیشه و گوشه‌ها': 'Glass & corners', 'شفافیت پنل‌ها': 'Panel opacity', 'گردی گوشه‌ها': 'Corner radius', 'اندازهٔ نوشته‌ها': 'Text size',
  'ظاهر موبایل': 'Phone look', 'دکمه‌های پخش': 'Playback buttons', 'فقط آیکون': 'Icons only', 'نوار پیشرفت': 'Progress bar', 'خط نوری': 'Glow line',
  'موجی (ساندکلود)': 'Waveform (SoundCloud)', 'صفحهٔ پخش': 'Player screen', 'تمام‌صفحه (بدون پس‌زمینهٔ منو)': 'Full screen (no menu background)',
  'معکوس شدن رنگ نوشته‌ها هر جا ویژوالایزر بهشون می‌خوره': 'Invert text colour wherever the visualizer touches it', 'نمایش آهنگ‌ها در لایبری': 'Library track view', 'چیدمان پلی‌لیست‌ها': 'Playlist layout', 'کارت (کلاژ کاور)': 'Cards (cover collage)', 'فشرده': 'Compact', 'پاک‌کردن': 'Clear', 'نمای لیست': 'List view', 
  'مربعی (کاور)': 'Squares (cover)', 'کارتی': 'Cards', 'تعداد ستون': 'Columns', 'گرد': 'Rounded', 'نقطه‌ای': 'Dots', 'سطحی': 'Area', 'ضربانی': 'Pulse',
  'ویدیو / GIF': 'Video / GIF', 'ویدیو یا GIF پس‌زمینه': 'Video or GIF background', 'انتخاب فایل…': 'Choose file…',
  'پس‌زمینهٔ متحرک حذف شد': 'Animated background removed', 'این فایل خیلی بزرگه (حداکثر ۴۰۰ مگابایت)': 'This file is too large (max 400 MB)',
  'فقط mp4 ، webm یا GIF': 'Only mp4, webm or GIF', 'ذخیرهٔ فایل ممکن نشد': 'Could not save the file',
  'حرکت‌های انگشتی: کشیدن چپ/راست = بعدی/قبلی، دو بار ضربه روی کاور = پخش/توقف، کشیدن مینی‌پلیر به بالا = باز شدن پخش': 'Gestures: swipe left/right = next/previous, double-tap the cover = play/pause, swipe the mini player up = open the player',
  'نمای پخش‌کننده': 'Player look', 'هر چی انتخاب کنی همین پایین نشون داده می‌شه. بعداً از تنظیمات هم عوض می‌شه.': 'Whatever you pick is shown right below. You can change it later in Settings.',
 
  'نوشته‌ای': 'Text', 'تمام‌صفحه': 'Full screen',
  'فونت انگلیسی': 'Latin font', 'فونت': 'Font',
  'ویژوالایزر': 'Visualizer', 'بلوکی': 'Blocks', 'میله‌ای': 'Bars', 'آینه‌ای': 'Mirror', 'موج': 'Wave', 'دایره‌ای': 'Circle', 'خاموش': 'Off', 'رنگین‌کمان': 'Rainbow',
  '۳۲ میله': '32 bars', '۴۸ میله': '48 bars', '۶۴ میله': '64 bars', '۹۶ میله': '96 bars', 'حساسیت': 'Sensitivity',
  'کاور': 'Cover', 'مربع': 'Square', 'صفحهٔ گرامافون': 'Vinyl', 'اندازه': 'Size',
  'ویجت دسکتاپ ': 'Desktop widget', 'با باز شدن برنامه، ویجت هم باز بشه': 'Open the widget when the app starts', 'ویجت همیشه روی پنجره‌ها بمونه': 'Keep widget above other windows', 'شفافیت ویجت': 'Widget opacity',
  'برداشتن از علاقه‌مندی‌ها': 'Remove from favorites',
  'افزودن به علاقه‌مندی‌ها ♥': 'Add to favorites ♥',
  'امتیاز': 'Rating',
  'بدون امتیاز': 'No rating',
  'به علاقه‌مندی‌ها اضافه شد': 'Added to favorites',
  'از علاقه‌مندی‌ها برداشته شد': 'Removed from favorites',
  'علاقه‌مندی‌ها': 'Favorites',
  'پرتکرارترین‌ها': 'Most played',
  'اخیراً پخش‌شده': 'Recently played',
  'اخیراً اضافه‌شده': 'Recently added',
  'امتیاز بالا (۴ و ۵ ستاره)': 'Top rated (4–5 stars)',
  '+ هوشمند': '+ Smart',
  '+ پلی‌لیست هوشمند': '+ Smart playlist',
  'آمار': 'Stats',
  'ویرایش شرط‌ها': 'Edit rules',
  'ویرایش شرط‌ها…': 'Edit rules…',
  'ساخت پلی‌لیست هوشمند از روی این…': 'New smart playlist from this…',
  'بیشترین پخش': 'Most played',
  'آخرین پخش': 'Last played',
  'تازه‌ترین اضافه‌شده': 'Newest added',
  'سال انتشار': 'Year',
  'ویرایش پلی‌لیست هوشمند': 'Edit smart playlist',
  'پلی‌لیست هوشمند جدید': 'New smart playlist',
  'آهنگ‌هایی که': 'Tracks that match',
  'همهٔ شرط‌ها': 'all conditions',
  'حداقل یکی از شرط‌ها': 'at least one condition',
  '+ شرط جدید': '+ Add condition',
  'حداکثر تعداد': 'Max items',
  'نامحدود': 'Unlimited',
  'بله': 'Yes',
  'خیر': 'No',
  'الان {n} آهنگ با این شرط‌ها می‌خونه': '{n} tracks match right now',
  'ذخیره شد': 'Saved',
  'مسیر فایل': 'File path',
  'امتیاز (۰ تا ۵)': 'Rating (0–5)',
  'تعداد پخش': 'Play count',
  'مدت (دقیقه)': 'Duration (min)',
  'چند روز پیش اضافه شده': 'Days since added',
  'چند روز پیش پخش شده': 'Days since last played',
  'علاقه‌مندی': 'Favorite',
  'شامل': 'contains',
  'شامل نیست': 'doesn\'t contain',
  'دقیقاً برابر': 'is exactly',
  'حداقل': 'at least',
  'حداکثر': 'at most',
  'دقیقاً': 'exactly',
  'هست': 'is',
  'تاریخ اضافه‌شدن': 'Date added',
  'فعلاً هیچ آهنگی با این شرط‌ها نمی‌خونه. با گوش دادن، علاقه‌مندی و امتیاز دادن این لیست پر می‌شه.': 'No tracks match these rules yet. Listening, favoriting and rating will fill this list.',
  '{n} ساعت': '{n} h',
  '{n} دقیقه': '{n} min',
  'کل دفعات پخش': 'Total plays',
  'زمان گوش‌دادن': 'Listening time',
  'آهنگ‌های شنیده‌شده': 'Tracks played',
  'امتیازدار': 'Rated',
  'پرتکرارترین آهنگ‌ها': 'Top tracks',
  'پرتکرارترین هنرمندها': 'Top artists',
  'هنوز آماری ثبت نشده. هر آهنگی که حداقل ۳۰ ثانیه (یا نصفش) گوش بدی یک بار شمرده می‌شه.': 'No stats yet. A track counts as played after 30 s (or half of a short track).',
  'پاک‌کردن همهٔ آمار، علاقه‌مندی‌ها و امتیازها': 'Clear all stats, favorites and ratings',
  'پاک‌کردن آمار': 'Clear stats',
  'آمار پخش، علاقه‌مندی‌ها و امتیازها پاک بشن؟ این کار برگشت‌پذیر نیست.': 'Clear play stats, favorites and ratings? This can\'t be undone.',
  'پاک کن': 'Clear',
  'آمار پاک شد': 'Stats cleared',
  'نسخهٔ فعلی': 'Current version',
  'بررسی به‌روزرسانی': 'Check for updates',
  'بررسی خودکار به‌روزرسانی هنگام باز شدن برنامه': 'Check for updates automatically at startup',
  'به‌روزرسانی': 'Update',
  'امضای فایل به‌روزرسانی معتبر نبود؛ نصب انجام نشد.': 'The update\'s signature could not be verified; nothing was installed.',
  'به اینترنت یا گیت‌هاب وصل نشدم. اتصال رو چک کن و دوباره امتحان کن.': 'Couldn\'t reach GitHub. Check your connection and try again.',
  'هنوز اطلاعات نسخهٔ جدیدی منتشر نشده.': 'No update information has been published yet.',
  'بررسی به‌روزرسانی ناموفق بود.': 'Update check failed.',
  'نسخهٔ {v} آماده‌ست': 'Version {v} is ready',
  'نسخهٔ {v} در دسترسه': 'Version {v} is available',
  'در حال بررسی…': 'Checking…',
  'آخرین نسخه رو داری ✓ (بررسی: {t})': 'You\'re up to date ✓ (checked {t})',
  'برنامه به‌روزه': 'You\'re up to date',
  'بررسی خودکار انجام نشد (احتمالاً آفلاین)': 'Automatic check failed (probably offline)',
  'نسخهٔ {v} آماده‌ست — دکمهٔ ↑ بالای صفحه': 'Version {v} is ready — use the ↑ button at the top',
  'پخش فعلی متوقف می‌شه و برنامه بعد از نصب خودش دوباره باز می‌شه. تنظیمات، پلی‌لیست‌ها و آمارت دست‌نخورده می‌مونن.': 'Playback stops and the app reopens by itself after installing. Your settings, playlists and stats are kept.',
  'نسخهٔ جدید Zoro Player': 'New Zoro Player version',
  'به‌روزرسانی و راه‌اندازی مجدد': 'Update and restart',
  'بعداً': 'Later',
  'این نسخه رو رد کن': 'Skip this version',
  'در حال دانلود…': 'Downloading…',
  'در حال نصب و راه‌اندازی مجدد…': 'Installing and restarting…',
  'نسخهٔ {v} رد شد': 'Version {v} skipped',
  'پخش‌کنندهٔ پیش‌فرض فایل‌های صوتی': 'Default player for audio files',
  'با این دکمه Zoro Player توی لیست «Open with» ویندوز ثبت می‌شه و صفحهٔ Default apps باز می‌شه. اونجا .mp3 و بقیهٔ فرمت‌ها رو روی Zoro Player بذار. (ویندوز اجازه نمی‌ده برنامه‌ها خودشون پیش‌فرض بشن.)': 'This registers Zoro Player in Windows\' “Open with” list and opens Default apps, where you set .mp3 and the other formats to Zoro Player. (Windows doesn\'t let apps make themselves the default.)',
  'تنظیم به‌عنوان پخش‌کنندهٔ پیش‌فرض': 'Set as default player',
  'ثبت شد؛ توی صفحهٔ Default apps، Zoro Player رو انتخاب کن': 'Registered — pick Zoro Player in Default apps',
  'ثبت انجام نشد: {e}': 'Registration failed: {e}',
  'متن': 'Lyrics',
  'متن آهنگ (Y)': 'Lyrics (Y)',
  'متن آهنگ': 'Lyrics',
  'جستجوی دوباره': 'Search again',
  'جستجوی دوباره در اینترنت': 'Search the internet again',
  'آپدیت اندروید دستیه: صفحهٔ دانلود رو باز کن، فایل APK جدید رو دانلود کن و روی نسخهٔ فعلی نصب کن. تنظیمات و کتابخونه‌ت دست‌نخورده می‌مونن.': 'Updating on Android is manual: open the download page, download the new APK and install it over the current one. Your settings and library stay untouched.',
  'باز کردن صفحهٔ دانلود (گیت‌هاب)': 'Open the download page (GitHub)',
  'عیب‌یابی (اندروید)': 'Diagnostics (Android)', 'نمایش گزارش': 'Show log', 'کپی گزارش': 'Copy log', 'پاک‌کردن': 'Clear', 'گزارش پخش': 'Playback log',
  'گزارش کپی شد': 'Log copied', 'گزارش پاک شد': 'Log cleared', 'کپی خودکار نشد؛ متن رو انتخاب و کپی کن': 'Could not copy automatically — select the text and copy it',
  'یه گزارش کوچیک از اتفاق‌های پخش (رفتن برنامه به بکگراند، دکمه‌های نوتیفیکیشن، خطای پخش…) نگه داشته می‌شه. اگه پخش توی بکگراند یا قفل صفحه مشکل داشت، بعدش اینجا رو باز کن، «کپی گزارش» رو بزن و برای من بفرست.': 'A small log of playback events (app going to background, notification buttons, playback errors…) is kept. If background / lock-screen playback misbehaves, open this afterwards, tap “Copy log” and send it to the developer.',
  'ویرایش متن': 'Edit lyrics', 'ویرایش یا افزودن متن آهنگ': 'Edit or add lyrics',
  'متن آهنگ رو اینجا بنویس یا پیست کن…': 'Type or paste the lyrics here…',
  'درج زمان': 'Insert time', 'حذف زمان‌ها': 'Remove times', 'حذف متن دستی': 'Delete manual lyrics', 'انصراف': 'Cancel', 'ذخیره': 'Save',
  'متن آهنگ ذخیره شد': 'Lyrics saved', 'متن دستی حذف شد': 'Manual lyrics deleted',
  'اگه آهنگ خودش متن داره (فایل .lrc یا داخل تگ)، به‌جاش از اینترنت بگیر': 'If the track has its own lyrics (.lrc file or tag), fetch them from the internet instead',
  'فقط وقتی کار می‌کنه که «دریافت متن از اینترنت» روشن باشه. اگه چیزی توی اینترنت پیدا نشد، همون متن خود آهنگ نشون داده می‌شه. متنی که خودت دستی بنویسی همیشه اولویت داره.': 'Only works while “Fetch lyrics from the internet” is on. If nothing is found online, the track’s own lyrics are shown. Lyrics you write by hand always win.',
  'ذخیرهٔ متن ممکن نشد: {e}': 'Could not save lyrics: {e}',
  'دریافت متن از اینترنت (LRCLIB)': 'Fetch lyrics from the internet (LRCLIB)',
  'نمایش خط فعلی زیر نام هنرمند': 'Show the current line under the artist',
  'فقط نام آهنگ، هنرمند، آلبوم و مدت\u200cزمان برای lrclib.net فرستاده می\u200cشه. اول فایل .lrc کنار آهنگ و متن داخل تگ بررسی می\u200cشه.': 'Only title, artist, album and duration are sent to lrclib.net. A .lrc file next to the song and lyrics inside the tags are checked first.',
  'این آهنگ بی\u200cکلامه 🎵': 'This track is instrumental 🎵',
  'متنی برای این آهنگ پیدا نشد.': 'No lyrics found for this track.',
  'آهنگی در حال پخش نیست.': 'Nothing is playing.',
  'در حال جستجوی متن…': 'Looking for lyrics…',
  'اتصال به اینترنت برقرار نشد؛ بعداً دوباره امتحان کن.': "Couldn't reach the internet; try again later.",
  'پس‌زمینهٔ کاور محو پشت متن آهنگ': 'Blurred cover background behind lyrics',
  'اندازهٔ متن آهنگ': 'Lyrics text size',
  'یکسان‌سازی بلندی صدا (ReplayGain)': 'Loudness normalization (ReplayGain)',
  'آهنگ': 'Track',
  'اگه آهنگ تگ ReplayGain داشته باشه، بلندی صداش با بقیه یکی می‌شه (بدون کلیپ شدن). آهنگ‌های بدون تگ دست نمی‌خورن.': 'If a track has ReplayGain tags its loudness is matched to the others (without clipping). Untagged tracks are left as they are.',
  'تنظیمات': 'Settings',
  'تنظیمات (,)': 'Settings (,)',
  'نمایش': 'Display',
  'سیستم و فایل‌ها': 'System & files',
  'پوشهٔ آهنگی روی گوشی پیدا نشد': 'No music folder found on the phone',
  '{n} آهنگ پیدا شد': '{n} tracks found',
  'آهنگی پیدا نشد؛ اجازهٔ دسترسی به آهنگ‌ها رو توی تنظیمات گوشی بده': 'No tracks found; allow access to audio in the phone settings',
  'برای ویرایش تگ آهنگ‌ها، اندروید باید اجازهٔ «دسترسی به همهٔ فایل‌ها» رو بدی. بعد از دادن اجازه برگرد و دوباره ذخیره کن.': 'To edit tags, Android needs the "All files access" permission. Grant it, come back and save again.',
  'دادن اجازه': 'Grant access',
  'عمومی': 'General', 'پخش بدون وقفه بین آهنگ‌ها (Gapless)': 'Gapless playback between tracks', 'کراس‌فید بین آهنگ‌ها (۰ = خاموش)': 'Crossfade between tracks (0 = off)', 'ادامهٔ آخرین آهنگ هنگام باز شدن برنامه': 'Resume last track on startup', 'بازنشانی همهٔ تنظیمات ظاهر': 'Reset all appearance settings',
  'Mono + کاور': 'Mono + cover',
  'با بستن پنجره، برنامه به ترای بره (بسته نشه)': 'Closing the window keeps the app running in the tray', 'نمایش Zoro Player': 'Show Zoro Player', 'خروج': 'Quit',
  'پوشه‌ها رو زیر نظر بگیر و آهنگ‌های جدید رو خودکار اضافه کن': 'Watch folders and add new tracks automatically', '{n} آهنگ جدید پیدا شد': '{n} new tracks found', '{n} آهنگ از پوشه‌ها حذف شده بود': '{n} tracks removed (deleted from disk)',
  'صف': 'Queue', 'صف پخش': 'Play queue', 'صف پخش (Q)': 'Play queue (Q)', 'بُر زدن بعدی‌ها': 'Shuffle upcoming', 'پاک‌کردن بعدی‌ها': 'Clear upcoming',
  'صف خالیه. یه آهنگ پخش کن یا با راست‌کلیک «افزودن به صف» رو بزن.': 'The queue is empty. Play a track or right-click → “Add to queue”.',
  '{n} آهنگ بعدی': '{n} up next', '{n} آهنگ قبلی…': '{n} earlier…', '+ {n} آهنگ دیگه…': '+ {n} more…', 'حذف از صف': 'Remove from queue',
  'برای پخش این فرمت (WMA / APE / WavPack…) فایل ffmpeg.exe لازمه؛ کنار برنامه بذارش.': 'Playing this format (WMA / APE / WavPack…) needs ffmpeg.exe — put it next to the app.',
  'تکرار': 'Repeat', 'قطع اتصال': 'Disconnect', 'اتصال به Spotify': 'Connect to Spotify',
  'پخش از خود اپ Spotify انجام می‌شه (اکولایزر و ویژوالایزر روش اثر نداره)؛ این‌جا فقط کنترل، جستجو و پلی‌لیست‌هاته. برای کنترل پخش، حساب Premium لازمه.': 'Playback happens in the Spotify app (the equalizer and visualizer don’t apply). This panel is only for control, search and your playlists. Controlling playback requires a Premium account.',
  'توی': 'At', 'یه اپ بساز (گزینهٔ Web API).': 'create an app (choose Web API).',
  'این آدرس رو دقیقاً توی Redirect URIs اپ اضافه کن:': 'Add this exact address to the app’s Redirect URIs:', 'کپی': 'Copy',
  'Client ID اپ رو این‌جا بچسبون و وصل شو:': 'Paste the app’s Client ID here and connect:', 'اتصال': 'Connect',
  'پخش تصادفی': 'Shuffle play', 'به‌روزرسانی دستگاه‌ها': 'Refresh devices', 'جستجو': 'Search', 'جستجوی آهنگ…': 'Search tracks…', '← بازگشت': '← Back',
  'Client ID باید یه رشتهٔ ۳۲ کاراکتری باشه (از داشبورد Spotify کپی کن).': 'The Client ID must be a 32-character string (copy it from the Spotify dashboard).',
  'مرورگر باز شد؛ ورود رو تأیید کن…': 'Your browser opened — approve the login…', 'اتصال انجام نشد: {e}': 'Connection failed: {e}', 'اتصال Spotify قطع شد': 'Spotify disconnected',
  'دستگاه فعالی پیدا نشد. اپ Spotify رو باز کن (یا یه دستگاه از لیست انتخاب کن).': 'No active device found. Open the Spotify app (or pick a device from the list).',
  'این کار به حساب Premium نیاز داره (یا مجاز نیست).': 'This needs a Premium account (or isn’t allowed).',
  'چیزی در حال پخش نیست': 'Nothing is playing', 'هیچ دستگاهی پیدا نشد': 'No devices found', 'بیشتر…': 'More…',
  'اسم آهنگ یا هنرمند رو بنویس…': 'Type a track or artist name…', 'پلی‌لیستی پیدا نشد.': 'No playlists found.',
  'این پلی‌لیست آهنگی نداره (یا فقط برای صاحبش قابل‌مشاهده‌ست).': 'This playlist has no tracks (or is only visible to its owner).',
  'به صف Spotify اضافه شد': 'Added to the Spotify queue', 'کپی شد': 'Copied',
  'این حساب اجازهٔ استفاده از اپ رو نداره؛ صاحب اپ باید Premium داشته باشه و حساب رو به اپ اضافه کرده باشه.': 'This account isn’t allowed to use the app: the app owner needs Premium and must have added this account to the app.',
  'تغییر عکس…': 'Set cover image…', 'حذف عکس': 'Remove image', 'عکس پلی‌لیست': 'Playlist image',
  /* library sheet */
  'پخش': 'Play', 'افزودن به پلی‌لیست': 'Add to playlist', 'حذف از پلی‌لیست': 'Remove from playlist', 'حذف از برنامه': 'Remove from app', 'لغو انتخاب': 'Clear selection',
  'جستجو در آهنگ، هنرمند، آلبوم…': 'Search title, artist, album…', 'شبکه': 'Grid', 'لیست': 'List', 'پلی‌لیست‌ها': 'Playlists',
  'بازگشت': 'Back', 'تصادفی': 'Shuffle', 'تغییر نام': 'Rename', 'حذف پلی‌لیست': 'Delete playlist',
  'قبلی': 'Previous', 'بعدی': 'Next', 'پخش / توقف': 'Play / pause', 'پخش / توقف (Space)': 'Play / pause (Space)', 'بی‌صدا (M)': 'Mute (M)', 'پخش تصادفی (S)': 'Shuffle (S)', 'تکرار (R)': 'Repeat (R)', 'سرعت پخش': 'Playback speed', 'تغییر حالت ویژوالایزر (V)': 'Change visualizer (V)',
  'همیشه روی بقیه پنجره‌ها': 'Always on top', 'بستن ویجت': 'Close widget', 'حذف از برنامه ': 'Remove from app', 'حذف همه': 'Remove all',
  'فایل‌های جداگانه': 'Individual files', 'هنوز پوشه‌ای اضافه نکردی.': 'No folders added yet.',
  /* dynamic (T) — app.js */
  '{n} آهنگ': '{n} tracks', '{n} فایل': '{n} files',
  'پلی‌لیست «{name}» — {n} آهنگ': 'Playlist “{name}” — {n} tracks', 'فقط «{name}» — {n} آهنگ': 'Only “{name}” — {n} tracks',
  'خطا در اسکن آهنگ‌ها: {e}': 'Scan error: {e}', '{n} آهنگ از «{name}» اضافه شد': '{n} tracks added from “{name}”',
  'توی این پوشه آهنگ قابل‌پخشی پیدا نشد': 'No playable tracks found in this folder', '{n} فایل اضافه شد': '{n} files added',
  'چیز جدیدی برای اضافه‌کردن پیدا نشد': 'Nothing new to add', 'اضافه شد ✓': 'Added ✓',
  'پخش این آهنگ ممکن نشد: {name}': 'Could not play: {name}', 'اول یه پوشه آهنگ اضافه کن': 'Add a music folder first',
  'همین آهنگ در حال پخشه': 'This track is already playing', 'بعد از آهنگ فعلی پخش می‌شه': 'Plays after the current track', 'به انتهای صف اضافه شد': 'Added to the end of the queue',
  'باز کردن ویجت ممکن نشد: {e}': 'Could not open the widget: {e}', 'تصویر برای ذخیره‌شدن زیادی بزرگه': 'Image is too large to save', 'این تصویر قابل‌باز شدن نبود': 'Could not open this image',
  'تنظیمات ظاهر بازنشانی شد': 'Appearance settings reset', '{n} آهنگ در کتابخانه است': '{n} tracks in the library', 'فقط آهنگ‌های این پوشه نمایش داده می‌شن': 'Showing only tracks from this folder',
  'یه اسم برای پیش‌تنظیم بنویس': 'Enter a name for the preset', '«{name}» ذخیره شد': '“{name}” saved', 'این فایل قابل‌پخش نیست': 'This file can’t be played',
  'خطا: {e}': 'Error: {e}', 'خطا در راه‌اندازی: {e}': 'Startup error: {e}',
  /* features.js */
  'این پلی‌لیست آهنگ قابل‌پخشی نداره': 'This playlist has no playable tracks', 'پلی‌لیست جدید': 'New playlist', 'نام پلی‌لیست': 'Playlist name', 'ساختن': 'Create',
  '«{name}» ساخته شد': '“{name}” created', '«{name}» ساخته شد و {n} آهنگ اضافه شد': '“{name}” created with {n} tracks',
  'تغییر نام پلی‌لیست': 'Rename playlist', 'حذف پلی‌لیست ': 'Delete playlist',
  'پلی‌لیست «{name}» حذف بشه؟ آهنگ‌ها و فایل‌ها دست‌نخورده می‌مونن.': 'Delete playlist “{name}”? The tracks and files stay untouched.', 'پلی‌لیست حذف شد': 'Playlist deleted',
  'تأیید': 'OK', 'انصراف': 'Cancel',
  'خواندن اطلاعات ممکن نشد: {e}': 'Could not read info: {e}', 'خواندن تصویر ممکن نشد: {e}': 'Could not read image: {e}',
  'مونو': 'Mono', 'استریو': 'Stereo', 'هنرمند آلبوم': 'Album artist', 'ژانر': 'Genre', 'سال': 'Year', 'شمارهٔ ترک': 'Track number', 'توضیح': 'Comment',
  'فرمت': 'Format', 'بیت‌ریت': 'Bitrate', 'نرخ نمونه': 'Sample rate', 'کانال': 'Channels', 'حجم': 'Size', 'آخرین تغییر': 'Modified', 'نام فایل': 'File name', 'مسیر': 'Path',
  'اطلاعات آهنگ': 'Track info', 'ویرایش نام و تگ‌ها…': 'Edit name & tags…', 'ویرایش نام و تگ‌ها': 'Edit name & tags', 'باز کردن محل فایل': 'Show in folder',
  'تغییر کاور…': 'Change cover…', 'حذف کاور': 'Remove cover',
  'این فایل فقط‌خواندنیه؛ احتمالاً ذخیرهٔ تگ‌ها ممکن نیست.': 'This file is read-only; saving tags will probably fail.',
  'فرمت WAV از کاور و هنرمند آلبوم داخل فایل پشتیبانی نمی‌کنه.': 'WAV doesn’t support embedded covers or album artist.',
  'سال یا شمارهٔ ترک معتبر نیست': 'Year or track number is invalid', 'نام فایل نباید خالی باشد': 'File name can’t be empty', 'تغییرات ذخیره شد': 'Changes saved',
  'حذف از برنامه ': 'Remove from app',
  '{n} آهنگ از برنامه حذف بشن؟ فایل‌ها روی دیسک دست‌نخورده می‌مونن و از تب «پوشه‌ها» می‌تونی برشون گردونی.': 'Remove {n} tracks from the app? Files on disk stay untouched and you can restore them from the “Folders” tab.',
  '{n} آهنگ از برنامه حذف شد': '{n} tracks removed from the app', 'آهنگ از برنامه حذف شد (فایل روی دیسک می‌مونه)': 'Track removed from the app (the file stays on disk)',
  'حذف': 'Remove',
  'پخش انتخاب‌شده‌ها ({n})': 'Play selected ({n})', 'پخش بعدی': 'Play next', 'افزودن به صف': 'Add to queue',
  '{n} آهنگ به «{name}» اضافه شد': '{n} tracks added to “{name}”', 'همه از قبل توی این پلی‌لیست بودن': 'All of them are already in this playlist', '+ پلی‌لیست جدید…': '+ New playlist…',
  'حذف از این پلی‌لیست': 'Remove from this playlist', 'حذف از این پلی‌لیست ({n})': 'Remove from this playlist ({n})', 'انتقال به بالا': 'Move up', 'انتقال به پایین': 'Move down',
  'کپی مسیر فایل': 'Copy file path', 'مسیر کپی شد': 'Path copied', 'کپی ممکن نشد': 'Copy failed', 'حذف از برنامه ({n})': 'Remove from app ({n})',
  'پخش تصادفی': 'Shuffle play', 'باز کردن در کتابخانه': 'Open in library', 'تغییر نام…': 'Rename…', 'ساخت کپی': 'Duplicate', '{name} (کپی)': '{name} (copy)',
  'پاک‌کردن موارد در دسترس‌نبوده ({n})': 'Clear unavailable entries ({n})', '{n} در دسترس نیست': '{n} unavailable',
  'بازگرداندن آهنگ‌های حذف‌شده ({n})': 'Restore removed tracks ({n})', '{n} آهنگ برگردونده شد': '{n} tracks restored',
  'نمایش آهنگ‌های این پوشه': 'Show tracks in this folder', 'باز کردن پوشه در اکسپلورر': 'Open folder in Explorer', 'اسکن دوبارهٔ همه': 'Rescan all', 'حذف پوشه از برنامه': 'Remove folder from app',
  'نتیجه‌ای پیدا نشد.': 'No results.', 'کتابخانه خالیه. از تب «پوشه‌ها» یه پوشه اضافه کن.': 'The library is empty. Add a folder from the “Folders” tab.',
  '{n} پلی‌لیست': '{n} playlists', 'هنوز پلی‌لیستی نساختی.': 'No playlists yet.',
  'این پلی‌لیست خالیه. از بخش «آهنگ‌ها» چند آهنگ رو انتخاب کن و «افزودن به پلی‌لیست» رو بزن.': 'This playlist is empty. Select tracks in “Tracks” and choose “Add to playlist”.',
  '{n} انتخاب شد': '{n} selected',
  /* android widgets + lyric editor + tag notes (audit) */
  'ویجت هوم‌اسکرین': 'Home-screen widgets', 'تم ویجت': 'Widget theme', 'تیره': 'Dark', 'روشن': 'Light', 'رنگِ کاور': 'Cover colour', 'رنگ کاور': 'Cover colour',
  'سه ویجت داری: Zoro Mini، Zoro Card و Zoro Lyrics (سه‌تویک: متن آهنگ + پیشرفت + کنترل). با نگه داشتن هوم‌اسکرین → ویجت‌ها اضافه‌شون کن. متن آهنگ وقتی نشون داده می‌شه که آهنگ لیریک همگام داشته باشه.':
    'There are three widgets: Zoro Mini, Zoro Card and Zoro Lyrics (3-in-1: lyrics + progress + controls). Long-press the home screen → Widgets to add them. Lyrics show only when the track has synced lyrics.',
  'برای متن همگام، هر خط رو با زمان شروع کن:': 'For synced lyrics, start each line with a time stamp:', '[01:23.45] متن خط': '[01:23.45] line text',
  '. وقتی آهنگ پخش می‌شه، مکان‌نما رو روی یه خط بذار و «درج زمان» رو بزن؛ زمان فعلی به اول خط اضافه می‌شه و مکان‌نما می‌ره خط بعدی. متن دستی فقط توی برنامه ذخیره می‌شه و به فایل آهنگ دست نمی‌زنه.':
    '. While the song plays, put the cursor on a line and press “Insert time”; the current time is added to the start of the line and the cursor moves to the next one. Manual lyrics are stored in the app only and never touch the audio file.',
  'تگ‌های داخل این فایل خراب بودن و خونده نشدن. چیزی که اینجا می‌نویسی و ذخیره می‌کنی جای تگ خراب رو می‌گیره.': 'The tags inside this file were damaged and could not be read. Whatever you write here and save will replace the damaged tags.',
  /* themes */
  'ساده': 'Minimal', 'از روی کاور': 'From the cover', 'رنگی': 'Colourful', 'Mono + کاور رنگی': 'Mono + colour cover',
  'رنگ‌های کاور': 'Cover colours', 'رنگ کاور (ساده)': 'Cover colour (soft)', 'پوسته‌های آماده': 'Theme presets',
  /* onboarding */
  'به Zoro Player خوش اومدی': 'Welcome to Zoro Player', 'چند قدم کوتاه تا پلیری که مطابق سلیقهٔ خودته. هر چیزی رو بعداً هم می‌تونی از تنظیمات عوض کنی.': 'A few short steps to a player set up your way. You can change everything later in Settings.',
  'بزن بریم': "Let's go", 'بعدی': 'Next', 'رد شدن': 'Skip', 'شروع': 'Start', 'ظاهر برنامه': 'App look',
  'یه پوسته انتخاب کن؛ همین الان روی کل برنامه اعمال می‌شه.': 'Pick a theme; it is applied to the whole app right away.',
  'خاموش کنی، کاورها رنگی نشون داده می‌شن': 'Turn it off to see covers in colour',
  'آهنگ‌های گوشی': 'Songs on your phone', 'آهنگ‌هات': 'Your music',
  'برنامه پوشه‌های موسیقی گوشی (Music، Download و…) رو اسکن می‌کنه. اگه اجازهٔ دسترسی به آهنگ‌ها رو خواست، قبول کن.': 'The app scans your phone’s music folders (Music, Download…). If it asks for permission to access audio, accept.',
  'اسکن آهنگ‌های گوشی': 'Scan songs on this phone',
  'می‌تونی رد بشی و بعداً از تب «پوشه‌ها» اسکن کنی.': 'You can skip this and scan later from the “Folders” tab.',
  'پوشه‌ای که آهنگ‌هات توشه رو انتخاب کن؛ همهٔ آهنگ‌های داخلش، با زیرپوشه‌ها، اضافه می‌شن. هر چند تا پوشه خواستی اضافه کن.': 'Choose the folder that holds your music; every song inside, including subfolders, is added. Add as many folders as you like.',
  'افزودن پوشه': 'Add folder', 'افزودن فایل': 'Add files', 'می‌تونی رد بشی و بعداً از تب «پوشه‌ها» اضافه کنی.': 'You can skip this and add folders later from the “Folders” tab.',
  'از {m} پوشه': 'from {m} folders', 'چند تنظیم سریع': 'A few quick settings',
  'ادامه از آخرین آهنگ': 'Resume the last track', 'موقع باز شدن برنامه، از همون جایی که مونده بودی': 'When the app opens, continue where you left off',
  'جستجوی آنلاین متن آهنگ': 'Look up lyrics online', 'از LRCLIB؛ فقط عنوان و هنرمند فرستاده می‌شه': 'From LRCLIB; only the title and artist are sent',
  'پس‌زمینهٔ تار پشت متن آهنگ': 'Blurred backdrop behind lyrics', 'بررسی خودکار به‌روزرسانی': 'Check for updates automatically',
  'دکمهٔ بستن، برنامه رو به نوار وظیفه می‌بره': 'The close button sends the app to the tray', 'نمایشگر موسیقی': 'Music visualizer',
  'برای پخش بی‌وقفه تو پس‌زمینه، تو تنظیمات گوشی بهینه‌سازی باتری رو برای Zoro Player خاموش کن.': 'For uninterrupted background playback, turn off battery optimisation for Zoro Player in your phone’s settings.',
  'همه‌چی آماده‌ست': 'All set', 'هر وقت خواستی از ⚙ تنظیمات همه‌چیز رو عوض کن. لذت ببر!': 'Change anything any time from ⚙ Settings. Enjoy!',
  'راه‌اندازی اولیه': 'First-run setup', 'اجرای دوبارهٔ راه‌اندازی': 'Run setup again',
  'برای پیدا کردن آهنگ‌ها، برنامه به فایل‌های صوتی گوشی (و برای کنترل پخش از نوتیفیکیشن، به اجازهٔ اعلان‌ها) نیاز داره. روی دکمه بزن و تو پنجرهٔ سیستم «اجازه» رو انتخاب کن؛ بعد پوشه‌های موسیقی گوشی (Music، Download و…) اسکن می‌شن.': 'To find your songs the app needs access to the audio files on your phone (and notification permission for playback controls). Tap the button and choose “Allow” in the system dialog; then the phone’s music folders (Music, Download…) are scanned.',
  'دادن اجازه و اسکن آهنگ‌ها': 'Allow access & scan songs', 'اجازهٔ دسترسی به آهنگ‌ها داده شده': 'Access to your songs is allowed', 'هنوز اجازهٔ دسترسی به آهنگ‌ها داده نشده': 'Access to your songs has not been allowed yet',
  'اجازه داده نشد؛ می‌تونی از تنظیمات گوشی بدی': 'Permission was not granted; you can allow it in your phone’s settings',
  /* desktop widgets */
  'ویجت‌ها': 'Widgets', 'ویجت‌های دسکتاپ': 'Desktop widgets', 'باز کردن': 'Open', 'بستن': 'Close',
  'ویجت‌ها پنجره‌های کوچیکی‌ان که کنار برنامه روی دسکتاپ می‌مونن. هر کدوم رو جدا باز و تنظیم کن؛ جاشون رو با کشیدن عوض کن، یادش می‌مونه.': 'Widgets are small windows that stay on your desktop next to the app. Open and tune each one separately; drag it to move it — its position is remembered.',
  'با باز شدن برنامه، خودکار باز بشه': 'Open automatically when the app starts', 'همیشه روی پنجره‌ها بمونه': 'Keep on top of other windows',
  'شفافیت': 'Opacity', 'اندازه': 'Size', 'کوچک': 'Small', 'متوسط': 'Medium', 'بزرگ': 'Large', 'خیلی بزرگ': 'Extra large',
  'ویجت کوچک': 'Mini widget', 'پلیر فشرده: کاور، نمایشگر موسیقی و کنترل پخش.': 'A compact player: cover, visualizer and playback controls.',
  'ویجت متن آهنگ': 'Lyrics widget', 'متن همگام آهنگ به‌صورت زنده، با خط قبلی و بعدی، کاور و کنترل.': 'Live synced lyrics with the previous and next line, cover and controls.',
  'ویجت نمایشگر موسیقی': 'Visualizer widget', 'یه نمایشگر بزرگ و جدا با چند سبک، رنگ‌گرفته از کاور.': 'A large stand-alone visualizer in several styles, coloured from the cover.',
  'سبک': 'Style', 'متن آهنگ روی دسکتاپ (والپیپر)': 'Lyrics on the desktop (wallpaper)',
  'متن آهنگ بزرگ و درخشان روی کل صفحه، زیر همهٔ پنجره‌ها؛ کلیک‌ها ازش رد می‌شن و کاری با آیکون‌های دسکتاپ نداره.': 'Big glowing lyrics across the whole screen, under every window; clicks pass straight through and desktop icons are untouched.',
  'اندازهٔ متن': 'Text size', 'چینش': 'Alignment', 'چپ': 'Left', 'وسط': 'Centre', 'راست': 'Right', 'جای عمودی': 'Vertical position', 'بالا': 'Top', 'پایین': 'Bottom', 'درخشش': 'Glow',
};
const EN = new Map(Object.entries(EN_RAW).map(([k, v]) => [norm(k), v]));

let lang = 'fa';
try { const s = JSON.parse(localStorage.getItem('zp.lang')); if (s === 'en' || s === 'fa') lang = s; } catch { /* default */ }

function T(key, vars) {
  let s = key;
  if (lang === 'en') { const v = EN.get(norm(key)); if (v !== undefined) s = v; }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}

/* ── DOM translator ── */
const ATTRS = ['title', 'placeholder', 'data-title', 'aria-label'];
const tRec = new WeakMap();          // text node -> { src, out }
const aRec = new WeakMap();          // element -> { attr: { src, out } }
const FA_RE = /[؀-ۿ]/;
const skip = n => { const el = n.nodeType === 1 ? n : n.parentElement; return !el || !!el.closest('[data-no-i18n],script,style'); };

function doText(n) {
  if (skip(n)) return;
  const cur = n.data, r = tRec.get(n);
  if (r && cur === r.out) { if (lang === 'fa') { n.data = r.src; tRec.delete(n); } return; }
  if (lang !== 'en' || !FA_RE.test(cur) && !EN.has(norm(cur))) return;
  const v = EN.get(norm(cur)); if (v === undefined) return;
  const out = cur.replace(cur.trim(), v);
  tRec.set(n, { src: cur, out }); n.data = out;
}
function doAttrs(el) {
  if (skip(el)) return;
  let rec = aRec.get(el);
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a), r = rec && rec[a];
    if (r && cur === r.out) { if (lang === 'fa') { el.setAttribute(a, r.src); delete rec[a]; } continue; }
    if (lang !== 'en') continue;
    const v = EN.get(norm(cur)); if (v === undefined) continue;
    if (!rec) { rec = {}; aRec.set(el, rec); }
    rec[a] = { src: cur, out: v }; el.setAttribute(a, v);
  }
}
function walk(root) {
  if (root.nodeType === 3) { doText(root); return; }
  if (root.nodeType !== 1) return;
  if (skip(root)) return;
  doAttrs(root);
  for (let c = root.firstChild; c; c = c.nextSibling) walk(c);
}
let mo = null;
function pauseObs(fn) { if (mo) { mo.disconnect(); } try { fn(); } finally { if (mo) { mo.takeRecords(); observe(); } } }
function observe() { mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS }); }
function startObserver() {
  mo = new MutationObserver(list => {
    pauseObs(() => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
      }
    });
  });
  observe();
}

function apply() {
  const html = document.documentElement;
  html.lang = lang; html.dir = lang === 'fa' ? 'rtl' : 'ltr';
  document.body.dataset.lang = lang;
  pauseObs(() => walk(document.documentElement));
}
function setLang(l, quiet) {
  if (l !== 'fa' && l !== 'en') return;
  lang = l;
  try { localStorage.setItem('zp.lang', JSON.stringify(l)); } catch { /* ignore */ }
  apply();
  document.dispatchEvent(new CustomEvent('zp:lang', { detail: l }));
  if (!quiet) try { const e = window.__TAURI__ && window.__TAURI__.event; if (e && e.emit) e.emit('zp-lang', l); } catch { /* ignore */ }
}

window.T = T;
window.I18N = { T, get lang() { return lang; }, setLang, apply, has: k => EN.has(norm(k)), norm, keys: () => [...EN.keys()] };

const boot = () => {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  document.body.dataset.lang = lang;
  if (lang === 'en') pauseObs(() => walk(document.documentElement));
  startObserver();
  // language switch controls: any [data-lang-set] button; #btnLang toggles
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-lang-set]');
    if (b) setLang(b.dataset.langSet);
    else if (e.target.closest && e.target.closest('#btnLang')) setLang(lang === 'fa' ? 'en' : 'fa');
  });
  syncLangUI();
  document.addEventListener('zp:lang', syncLangUI);
};
function syncLangUI() {
  document.querySelectorAll('[data-lang-set]').forEach(b => b.classList.toggle('on', b.dataset.langSet === lang));
  const bl = document.getElementById('btnLang'); if (bl) { bl.firstElementChild.textContent = lang === 'fa' ? 'EN' : 'فا'; }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
