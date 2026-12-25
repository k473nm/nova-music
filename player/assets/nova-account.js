// NOVA account: one login / sign-up screen for Android and Windows, plus the cloud sync panel.
// Sign in with the same email on the phone and on the computer to keep the same library.
// Loaded last, after nova-sync.js.

(() => {
  const client = () => (window.NOVA_BACKEND?.ready ? window.NOVA_BACKEND.client : null);
  const USER_ICON = (size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`;

  let session = null;
  let overlay = null;
  let tab = 'login';
  let syncing = false;
  let notice = null;
  let cloudCount = null;
  let cloudError = null;
  let mode = localStorage.getItem('nova-sync-mode') || 'both';
  if (!['up', 'down', 'both'].includes(mode)) mode = 'both';

  /* ---------- Styles ---------- */
  const style = document.createElement('style');
  style.textContent = `
    .na-nav-label { display: inline-block; max-width: 132px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: middle; font-weight: 500; }
    .na-top-btn svg { display: block; }
    .na-card { width: min(470px, 100%); max-height: 92vh; overflow-y: auto; padding: 0 0 18px; text-align: start; position: relative; }
    .na-hero { position: relative; padding: 26px 22px 18px; text-align: center; background: radial-gradient(380px 170px at 50% 0%, rgba(255, 107, 107, .32), transparent 72%); border-bottom: 1px solid rgba(255, 255, 255, .08); }
    .na-logo { width: 52px; height: 52px; filter: drop-shadow(0 8px 22px rgba(204, 51, 51, .6)); }
    .na-kicker { display: block; margin-top: 8px; font: 700 10px var(--latin); letter-spacing: 2.5px; color: var(--gold); }
    .na-hero h2 { margin: 4px 0 2px; font-size: 1.3rem; }
    .na-hero p { margin: 0; font-size: 12px; opacity: .75; line-height: 1.9; }
    .na-x { position: absolute; top: 12px; left: 12px; width: 38px; height: 38px; border: 0; border-radius: 50%; background: rgba(255, 255, 255, .08); color: inherit; font-size: 20px; line-height: 1; cursor: pointer; }
    .na-body { padding: 16px 22px 0; }
    .na-tabs { display: flex; gap: 6px; padding: 5px; margin-bottom: 14px; border-radius: 999px; background: rgba(255, 255, 255, .06); }
    .na-tabs button { flex: 1; min-height: 42px; border: 0; border-radius: 999px; background: transparent; color: inherit; opacity: .7; font: inherit; font-weight: 600; font-size: 13px; cursor: pointer; transition: .25s; }
    .na-tabs button.on { background: linear-gradient(120deg, #d94141, #8c1c24); color: #fff; opacity: 1; box-shadow: 0 10px 24px rgba(204, 51, 51, .35); }
    .na-form { display: grid; gap: 12px; }
    .na-form label { display: grid; gap: 6px; font-size: 12px; color: var(--muted); }
    .na-form input { width: 100%; min-height: 50px; padding: 0 16px; border: 1px solid rgba(255, 255, 255, .14); border-radius: 16px; background: rgba(255, 255, 255, .06); color: var(--text); font: inherit; font-size: 14px; outline: 0; transition: .2s; }
    .na-form input::placeholder { color: var(--muted); opacity: .7; }
    .na-form input:focus { border-color: #ff6b6b; box-shadow: 0 0 0 4px rgba(204, 51, 51, .18); }
    .na-form .nova-access-main { width: 100%; min-height: 52px; margin-top: 4px; font: inherit; font-weight: 700; cursor: pointer; }
    .nova-access-main[disabled] { opacity: .6; cursor: progress; }
    .na-error { margin: 0; padding: 10px 14px; border-radius: 14px; font-size: 12px; line-height: 1.8; background: rgba(255, 107, 107, .12); color: #ffb3b3; border: 1px solid rgba(255, 107, 107, .3); }
    .na-error.ok { background: rgba(231, 185, 108, .12); color: #f1d19b; border-color: rgba(231, 185, 108, .35); }
    .na-hint { display: block; margin: 14px 22px 0; font-size: 11px; line-height: 1.9; color: var(--muted); opacity: .85; }
    .na-user { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 20px; background: rgba(255, 255, 255, .06); border: 1px solid rgba(255, 255, 255, .08); }
    .na-avatar { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; font: 800 18px var(--latin); color: #fff; background: linear-gradient(135deg, #ff6b6b, #7d1520); box-shadow: 0 10px 24px rgba(204, 51, 51, .4); flex: none; }
    .na-user > div { flex: 1; min-width: 0; }
    .na-user b { display: block; font-size: 13px; }
    .na-user small { display: block; font-size: 11px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; text-align: right; }
    .na-signout { min-height: 38px; padding: 0 14px; border: 1px solid rgba(255, 255, 255, .14); border-radius: 999px; background: transparent; color: inherit; font: inherit; font-size: 12px; cursor: pointer; flex: none; }
    .na-sync { margin-top: 16px; }
    .na-sync h3 { margin: 0 0 4px; font-size: 15px; }
    .na-sub { margin: 0 0 10px; font-size: 11.5px; color: var(--muted); line-height: 1.9; }
    .na-counts { display: flex; gap: 8px; margin: 0 0 12px; flex-wrap: wrap; }
    .na-counts span { padding: 6px 12px; border-radius: 999px; background: rgba(255, 255, 255, .07); font-size: 11.5px; }
    .na-counts b { color: var(--gold); }
    .na-modes { display: grid; gap: 8px; margin-bottom: 14px; }
    .na-modes label { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid rgba(255, 255, 255, .1); border-radius: 16px; background: rgba(255, 255, 255, .04); cursor: pointer; transition: .2s; }
    .na-modes label.on { border-color: rgba(255, 107, 107, .6); background: rgba(204, 51, 51, .16); }
    .na-modes input { position: absolute; opacity: 0; pointer-events: none; }
    .na-radio { width: 20px; height: 20px; flex: none; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .3); display: grid; place-items: center; }
    .na-modes label.on .na-radio { border-color: #ff6b6b; }
    .na-modes label.on .na-radio::after { content: ''; width: 10px; height: 10px; border-radius: 50%; background: #ff6b6b; }
    .na-modes b { display: block; font-size: 12.5px; font-weight: 600; }
    .na-modes small { display: block; font-size: 11px; color: var(--muted); line-height: 1.7; }
    .na-progress { margin: 0 0 12px; }
    .na-bar { height: 8px; border-radius: 99px; background: rgba(255, 255, 255, .1); overflow: hidden; }
    .na-bar i { display: block; width: 0; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #ff6b6b, #cc3333); transition: width .3s; }
    .na-progress.busy .na-bar i { width: 35%; animation: na-slide 1.2s ease-in-out infinite; }
    @keyframes na-slide { 0% { margin-inline-start: 0; } 50% { margin-inline-start: 65%; } 100% { margin-inline-start: 0; } }
    .na-step { display: block; margin-top: 7px; font-size: 11.5px; color: var(--muted); min-height: 18px; }
    .na-go { width: 100%; min-height: 52px; font: inherit; font-weight: 700; cursor: pointer; }
    .na-offline { padding: 20px 4px 8px; text-align: center; }
    .na-offline p { margin: 0 0 6px; font-size: 14px; }
    .na-offline small { display: block; color: var(--muted); font-size: 11.5px; line-height: 1.9; }
    body.light .na-card { color: #3a1a26; background: linear-gradient(160deg, #fff7f2, #f3e2dc); }
    body.light .na-form input { background: rgba(120, 40, 60, .06); border-color: rgba(120, 40, 80, .16); color: #3a1a26; }
    body.light .na-user, body.light .na-counts span, body.light .na-modes label { background: rgba(120, 40, 60, .06); border-color: rgba(120, 40, 80, .16); }
    body.light .na-x { background: rgba(120, 40, 80, .1); }
    body.light .na-form label, body.light .na-sub, body.light .na-modes small, body.light .na-step, body.light .na-user small, body.light .na-hint { color: #7b5a66; }
  `;
  document.head.append(style);

  /* ---------- Helpers ---------- */
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function friendly(error, forSync = false) {
    const message = String(error?.message || error || '');
    if (/invalid login credentials/i.test(message)) return 'ایمیل یا رمز عبور درست نیست.';
    if (/email not confirmed/i.test(message)) return 'ایمیلت هنوز تأیید نشده. روی لینک ایمیل بزن و بعد وارد شو.';
    if (/already registered|already exists/i.test(message)) return 'این ایمیل قبلاً ثبت شده؛ از تب «ورود» وارد شو.';
    if (/password/i.test(message) && /(6|least|short)/i.test(message)) return 'رمز عبور باید حداقل ۶ حرف باشد.';
    if (/rate limit|too many/i.test(message)) return 'تعداد تلاش‌ها زیاد بود؛ کمی بعد دوباره امتحان کن.';
    if (/failed to fetch|network|load failed|fetch/i.test(message)) return 'اینترنت وصل نیست یا سرور پاسخ نمی‌دهد.';
    if (forSync) {
      if (/bucket|not found|does not exist/i.test(message)) return 'فضای ذخیره‌سازی ابری هنوز درست تنظیم نشده است.';
      if (/row-level security|policy|permission|unauthorized|jwt/i.test(message)) return 'دسترسی حسابت کامل نیست؛ خارج شو و دوباره وارد شو.';
      if (/file-unavailable/i.test(message)) return 'یکی از فایل‌های موسیقی روی دستگاه پیدا نشد.';
      if (/save-failed/i.test(message)) return 'ذخیرهٔ فایل روی کامپیوتر انجام نشد.';
      if (/download-unavailable/i.test(message)) return 'دریافت فایل از حساب انجام نشد؛ دوباره تلاش کن.';
      return 'یک آهنگ همگام نشد؛ دوباره تلاش کن.';
    }
    return 'مشکلی پیش آمد؛ دوباره تلاش کن.';
  }

  function updateButton() {
    const label = document.querySelector('#nova-account-btn .na-nav-label');
    const top = document.getElementById('nova-account-top');
    if (label) label.textContent = session ? (session.user.email || 'حساب من') : 'ورود / ثبت‌نام';
    if (top) top.setAttribute('aria-label', session ? 'حساب من' : 'ورود یا ثبت‌نام');
  }

  /* ---------- Buttons in the sidebar and top bar ---------- */
  function ensureButtons() {
    if (!document.getElementById('nova-account-btn')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'nova-account-btn';
      button.className = 'nav-item nova-account-btn';
      button.innerHTML = `<span>${USER_ICON(20)}</span><b class="na-nav-label">ورود / ثبت‌نام</b>`;
      button.addEventListener('click', openModal);
      document.querySelector('.side-nav')?.append(button);
    }
    if (!document.getElementById('nova-account-top')) {
      const top = document.createElement('button');
      top.type = 'button';
      top.id = 'nova-account-top';
      top.className = 'icon-button na-top-btn';
      top.setAttribute('aria-label', 'ورود یا ثبت‌نام');
      top.innerHTML = USER_ICON(19);
      top.addEventListener('click', openModal);
      document.querySelector('.top-actions')?.prepend(top);
    }
    updateButton();
  }

  /* ---------- Modal ---------- */
  function openModal() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'nova-access na-overlay';
    overlay.innerHTML = `
      <div class="nova-access-card na-card" role="dialog" aria-modal="true" aria-labelledby="na-title">
        <button class="na-x" type="button" aria-label="بستن">×</button>
        <div class="na-hero">
          <img src="assets/nova-icon.svg" alt="" class="na-logo">
          <span class="na-kicker">NOVA ACCOUNT</span>
          <h2 id="na-title">حساب NOVA</h2>
          <p>آهنگ‌هایت را روی گوشی و کامپیوتر همراه داشته باش.</p>
        </div>
        <div class="na-body"></div>
        <small class="na-hint na-foot"></small>
      </div>`;
    overlay.querySelector('.na-x').addEventListener('click', closeModal);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) closeModal(); });
    document.body.append(overlay);
    renderModal();
  }

  function closeModal() {
    overlay?.remove();
    overlay = null;
  }

  function renderModal() {
    if (!overlay) return;
    const body = overlay.querySelector('.na-body');
    const foot = overlay.querySelector('.na-foot');
    if (!client()) {
      body.innerHTML = '<div class="na-offline"><p>سرویس حساب کاربری هنوز فعال نشده است.</p><small>بعد از فعال‌شدن، از همین‌جا وارد شو تا آهنگ‌هایت بین گوشی و کامپیوتر همگام شوند.</small></div>';
      foot.textContent = '';
      return;
    }
    if (session) renderSignedIn(body, foot);
    else renderAuth(body, foot);
  }

  function renderAuth(body, foot) {
    body.innerHTML = `
      <div class="na-tabs" role="tablist">
        <button type="button" role="tab" data-tab="login" class="${tab === 'login' ? 'on' : ''}">ورود</button>
        <button type="button" role="tab" data-tab="signup" class="${tab === 'signup' ? 'on' : ''}">ثبت‌نام</button>
      </div>
      <form class="na-form" novalidate>
        <label>ایمیل<input name="email" type="email" dir="ltr" autocomplete="email" inputmode="email" placeholder="you@example.com" required></label>
        <label>رمز عبور<input name="password" type="password" dir="ltr" autocomplete="${tab === 'signup' ? 'new-password' : 'current-password'}" placeholder="حداقل ۶ حرف" minlength="6" required></label>
        <p class="na-error" hidden></p>
        <button class="nova-access-main" type="submit">${tab === 'signup' ? 'ساختن حساب' : 'ورود به حساب'}</button>
      </form>`;
    foot.textContent = 'حساب فقط برای همگام‌سازی آهنگ‌ها بین دستگاه‌هاست؛ هر کس فقط آهنگ‌های خودش را می‌بیند.';

    body.querySelectorAll('.na-tabs button').forEach((button) => {
      button.addEventListener('click', () => { tab = button.dataset.tab; notice = null; renderModal(); });
    });

    const form = body.querySelector('.na-form');
    const errorBox = form.querySelector('.na-error');
    const submit = form.querySelector('button[type=submit]');
    if (notice) {
      errorBox.textContent = notice.text;
      errorBox.classList.toggle('ok', notice.type === 'ok');
      errorBox.hidden = false;
      notice = null;
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = form.email.value.trim();
      const password = form.password.value;
      const showError = (text, ok = false) => { errorBox.textContent = text; errorBox.classList.toggle('ok', ok); errorBox.hidden = false; };
      errorBox.hidden = true;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showError('ایمیل را درست وارد کن. مثال: name@example.com'); return; }
      if (password.length < 6) { showError('رمز عبور باید حداقل ۶ حرف باشد.'); return; }

      submit.disabled = true;
      submit.textContent = tab === 'signup' ? 'در حال ساختن حساب…' : 'در حال ورود…';
      try {
        const c = client();
        if (tab === 'signup') {
          const redirect = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : 'https://k473nm.github.io/nova-music/player/';
          const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
          if (error) throw error;
          if (!data.session) {
            tab = 'login';
            notice = { type: 'ok', text: 'حساب ساخته شد. ایمیل تأیید برایت فرستادیم؛ روی لینک آن بزن و بعد وارد شو.' };
            renderModal();
            return;
          }
          session = data.session;
          renderModal();
          updateButton();
          notify('حسابت ساخته شد.');
          return;
        }
        const { data, error } = await c.auth.signInWithPassword({ email, password });
        if (error) throw error;
        session = data.session;
        renderModal();
        updateButton();
      } catch (error) {
        if (!overlay) return;
        submit.disabled = false;
        submit.textContent = tab === 'signup' ? 'ساختن حساب' : 'ورود به حساب';
        showError(friendly(error));
      }
    });
  }

  function renderSignedIn(body, foot) {
    const email = session.user.email || '';
    const initial = (email.trim()[0] || 'N').toUpperCase();
    body.innerHTML = `
      <div class="na-user">
        <span class="na-avatar">${esc(initial)}</span>
        <div><b>وارد حسابت شدی</b><small dir="ltr">${esc(email)}</small></div>
        <button class="na-signout" type="button">خروج</button>
      </div>
      <div class="na-sync">
        <h3>همگام‌سازی موسیقی</h3>
        <p class="na-sub">فایل‌های موسیقی را بین این دستگاه و حسابت جابه‌جا کن.</p>
        <div class="na-counts">
          <span>این دستگاه: <b class="na-local">${faNumber(tracks.length)}</b> آهنگ</span>
          <span>حساب: <b class="na-cloud">…</b> آهنگ</span>
        </div>
        <div class="na-modes" role="radiogroup" aria-label="روش همگام‌سازی">
          ${[
            ['up', 'دستگاه → حساب', 'آهنگ‌های تازهٔ این دستگاه در حساب ذخیره شوند'],
            ['down', 'حساب → این دستگاه', 'آهنگ‌های حساب روی این دستگاه بیایند'],
            ['both', 'همگام‌سازی کامل', 'هر طرف که آهنگ تازه دارد، به طرف دیگر اضافه شود']
          ].map(([value, title, desc]) => `
            <label class="${mode === value ? 'on' : ''}">
              <input type="radio" name="na-mode" value="${value}" ${mode === value ? 'checked' : ''}>
              <i class="na-radio"></i>
              <span><b>${title}</b><small>${desc}</small></span>
            </label>`).join('')}
        </div>
        <div class="na-progress" hidden><div class="na-bar"><i></i></div><span class="na-step"></span></div>
        <p class="na-error na-sync-error" hidden></p>
        <button class="nova-access-main na-go" type="button">شروع همگام‌سازی</button>
      </div>`;
    foot.textContent = 'همگام‌سازی فقط فایل‌های موسیقی و متن ترانه را جابه‌جا می‌کند.';

    body.querySelector('.na-signout').addEventListener('click', async () => {
      try { await client().auth.signOut(); } catch (error) { /* already signed out */ }
      session = null;
      notice = null;
      tab = 'login';
      renderModal();
      updateButton();
    });

    body.querySelectorAll('.na-modes label').forEach((label) => {
      label.addEventListener('click', () => {
        mode = label.querySelector('input').value;
        localStorage.setItem('nova-sync-mode', mode);
        body.querySelectorAll('.na-modes label').forEach((item) => item.classList.toggle('on', item === label));
      });
    });

    const go = body.querySelector('.na-go');
    const progress = body.querySelector('.na-progress');
    const bar = progress.querySelector('.na-bar i');
    const step = progress.querySelector('.na-step');
    const errorBox = body.querySelector('.na-sync-error');

    go.addEventListener('click', async () => {
      if (syncing) return;
      if (!window.NOVA_SYNC) { errorBox.textContent = 'بخش همگام‌سازی بارگذاری نشد؛ برنامه را دوباره باز کن.'; errorBox.hidden = false; return; }
      syncing = true;
      go.disabled = true;
      go.textContent = 'در حال همگام‌سازی…';
      errorBox.hidden = true;
      progress.hidden = false;
      progress.classList.add('busy');
      bar.style.width = '';
      step.textContent = 'آماده‌سازی…';
      try {
        const result = await window.NOVA_SYNC.sync(mode, (info) => {
          if (!overlay) return;
          step.textContent = info.text || '';
          if (info.phase === 'done' || !info.total) return;
          progress.classList.remove('busy');
          bar.style.width = Math.max(4, Math.round((info.done / info.total) * 100)) + '%';
        });
        const parts = [];
        if (result.uploaded) parts.push('بارگذاری ' + faNumber(result.uploaded));
        if (result.downloaded) parts.push('دریافت ' + faNumber(result.downloaded));
        if (result.failed) parts.push('ناموفق ' + faNumber(result.failed));
        step.textContent = result.total ? 'تمام شد؛ ' + parts.join('، ') + '.' : 'همه‌چیز از قبل همگام بود.';
        progress.classList.remove('busy');
        bar.style.width = '100%';
        if (result.failed) {
          errorBox.textContent = friendly(result.errors[0], true) + (result.failed > 1 ? ' (' + faNumber(result.failed) + ' مورد ناموفق)' : '');
          errorBox.hidden = false;
        } else {
          notify(result.total ? 'همگام‌سازی تمام شد.' : 'همه‌چیز از قبل همگام بود.');
        }
        refreshCloudCount();
      } catch (error) {
        progress.classList.remove('busy');
        step.textContent = '';
        errorBox.textContent = friendly(error, true);
        errorBox.hidden = false;
      } finally {
        syncing = false;
        if (overlay) {
          go.disabled = false;
          go.textContent = 'شروع همگام‌سازی';
        }
      }
    });

    refreshCloudCount();
  }

  async function refreshCloudCount() {
    cloudCount = null;
    cloudError = null;
    try {
      cloudCount = await window.NOVA_SYNC?.countCloud?.();
    } catch (error) {
      cloudError = error;
    }
    if (!overlay) return;
    const box = overlay.querySelector('.na-cloud');
    if (box) box.textContent = cloudCount === null ? '—' : faNumber(cloudCount);
    const local = overlay.querySelector('.na-local');
    if (local) local.textContent = faNumber(tracks.length);
  }

  /* ---------- Start ---------- */
  ensureButtons();
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && overlay) closeModal(); });

  (async () => {
    const c = client();
    if (!c) return;
    try {
      const { data } = await c.auth.getSession();
      session = data?.session || null;
    } catch (error) {
      session = null;
    }
    updateButton();
    c.auth.onAuthStateChange((_event, next) => {
      session = next || null;
      updateButton();
      if (overlay) renderModal();
    });
  })();

  window.NOVA_ACCOUNT = {
    open: openModal,
    close: closeModal,
    state: () => ({ signedIn: Boolean(session), syncing })
  };
})();
