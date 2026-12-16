// First-run music access for the web / installed web app.
// Browsers cannot scan storage silently, so NOVA asks right away
// and opens the system picker from a real tap.
// The Android and desktop apps scan on their own and skip this.

(() => {
  const ASKED = 'nova-access-asked';

  const isAndroidApp = window.Capacitor?.getPlatform?.() === 'android';
  const isDesktopApp = Boolean(window.NOVA_DESKTOP?.supported);
  if (isAndroidApp || isDesktopApp) return;

  const isAndroidBrowser = /Android/i.test(navigator.userAgent);
  const canPickFolder = 'showDirectoryPicker' in window && !isAndroidBrowser;

  const hint = isAndroidBrowser
    ? 'در پنجرهٔ بعدی بخش «صوت» را باز کن، همهٔ آهنگ‌ها را انتخاب کن و تأیید بزن. برای اسکن خودکار کل حافظه، نسخهٔ APK را نصب کن.'
    : 'پوشهٔ موسیقی را انتخاب کن؛ زیرپوشه‌ها هم اضافه می‌شوند و بعداً همگام‌سازی می‌شوند.';

  function close(sheet) {
    sheet.remove();
  }

  function open() {
    const sheet = document.createElement('div');
    sheet.className = 'nova-access';
    sheet.innerHTML = `
      <div class="nova-access-card" role="dialog" aria-modal="true" aria-labelledby="nova-access-title">
        <div class="nova-access-icon">♫</div>
        <h2 id="nova-access-title">به موسیقی‌هایت دسترسی بده</h2>
        <p>NOVA فقط فایل‌هایی را می‌خواند که تو انتخاب کنی؛ همه روی همین دستگاه می‌مانند و به سرور نمی‌روند.</p>
        <button class="nova-access-main" type="button">انتخاب همهٔ موسیقی‌ها</button>
        <small>${hint}</small>
        <button class="nova-access-skip" type="button">بعداً</button>
      </div>`;

    sheet.querySelector('.nova-access-main').onclick = () => {
      localStorage.setItem(ASKED, '1');
      close(sheet);
      // This tap is the user gesture the browser needs to open the picker
      document.getElementById(canPickFolder ? 'folder-button' : 'file-input').click();
    };

    sheet.querySelector('.nova-access-skip').onclick = () => {
      sessionStorage.setItem(ASKED, '1');
      close(sheet);
    };

    document.body.append(sheet);
  }

  window.addEventListener('load', () => {
    // Wait for the saved library to load, then ask only if it is still empty
    setTimeout(() => {
      const empty = !document.getElementById('empty-state')?.hidden;
      const asked = localStorage.getItem(ASKED) || sessionStorage.getItem(ASKED);
      if (empty && !asked) open();
    }, 1500);
  });
})();
