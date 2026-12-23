// NOVA sound studio: the audio tools of a serious player.
//  Equalizer (10 bands, presets), volume boost up to 300%, bass and treble,
//  stereo width (0% is mono), balance, reverb, loudness leveling,
//  speed with pitch lock, and an A-B repeat.
// Loaded after nova-spotify.js; it replaces the simple equalizer from that file.

(() => {
  const FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const LABELS = ['۳۱', '۶۲', '۱۲۵', '۲۵۰', '۵۰۰', '1k', '2k', '4k', '8k', '16k'];
  const PRESETS = {
    'بدون تغییر': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    'تقویت بم': [7, 6, 5, 3, 1, 0, 0, 0, 0, 0],
    'تقویت زیر': [0, 0, 0, 0, 0, 1, 3, 5, 6, 7],
    'صدای انسان': [-2, -2, -1, 1, 3, 4, 4, 2, 0, -1],
    'راک': [5, 4, 2, -1, -2, -1, 2, 4, 5, 6],
    'پاپ': [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
    'جاز': [3, 2, 1, 2, -2, -2, 0, 1, 3, 4],
    'کلاسیک': [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
    'الکترونیک': [6, 5, 1, 0, -2, 2, 1, 2, 5, 6],
    'هیپ‌هاپ': [6, 5, 2, 3, -1, -1, 2, 0, 2, 3],
    'آکوستیک': [4, 4, 3, 1, 2, 1, 2, 3, 3, 2],
    'شبانه (آرام)': [3, 2, 1, 0, 0, 0, -1, -2, -3, -4]
  };
  const REVERBS = { 'خاموش': null, 'اتاق': { seconds: 0.8, decay: 3, wet: 0.22 }, 'سالن': { seconds: 2.2, decay: 2.2, wet: 0.3 }, 'کلیسا': { seconds: 4, decay: 1.6, wet: 0.35 } };

  const defaults = () => ({
    preset: 'بدون تغییر', gains: [...PRESETS['بدون تغییر']], preamp: 0, boost: 100,
    bass: 0, treble: 0, width: 100, balance: 0, reverb: 'خاموش', loud: false, speed: 1, pitchLock: true
  });
  let st = defaults();
  let chain = null;
  let saveTimer;

  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => storeRecord('settings', 'readwrite', (s) => s.put({ key: 'studio', value: st })).catch(() => {}), 300);
  };
  const el = (tag, cls, html) => { const node = document.createElement(tag); if (cls) node.className = cls; if (html) node.innerHTML = html; return node; };
  const dbToGain = (db) => Math.pow(10, db / 20);

  /* ---------- Audio chain ---------- */
  function impulse(ctx, seconds, decay) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
    return buffer;
  }

  function build() {
    if (chain || !audioContext || !sourceNode) return;
    const ctx = audioContext;
    const node = (type) => ctx['create' + type]();

    const preamp = node('Gain');
    const eq = FREQS.map((frequency, i) => {
      const filter = node('BiquadFilter');
      filter.type = i === 0 ? 'lowshelf' : i === FREQS.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = frequency;
      filter.Q.value = 1.1;
      return filter;
    });
    const bass = node('BiquadFilter');
    bass.type = 'lowshelf'; bass.frequency.value = 110;
    const treble = node('BiquadFilter');
    treble.type = 'highshelf'; treble.frequency.value = 7500;

    // Stereo width: every channel is mixed into both sides; width 0 gives mono
    const stereo = node('Gain');
    stereo.channelCount = 2; stereo.channelCountMode = 'explicit'; stereo.channelInterpretation = 'speakers';
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    const mix = { ll: node('Gain'), rl: node('Gain'), lr: node('Gain'), rr: node('Gain') };
    split.connect(mix.ll, 0); split.connect(mix.lr, 0);
    split.connect(mix.rl, 1); split.connect(mix.rr, 1);
    mix.ll.connect(merge, 0, 0); mix.rl.connect(merge, 0, 0);
    mix.lr.connect(merge, 0, 1); mix.rr.connect(merge, 0, 1);

    const room = node('Gain');
    const dry = node('Gain');
    const wet = node('Gain');
    const convolver = node('Convolver');
    const roomOut = node('Gain');
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : node('Gain');
    const compressor = node('DynamicsCompressor');
    const master = node('Gain');

    sourceNode.disconnect();
    sourceNode.connect(preamp);
    let last = preamp;
    [...eq, bass, treble, stereo].forEach((n) => { last.connect(n); last = n; });
    last.connect(split);
    merge.connect(room);
    room.connect(dry); dry.connect(roomOut);
    room.connect(convolver); convolver.connect(wet); wet.connect(roomOut);
    roomOut.connect(pan); pan.connect(compressor); compressor.connect(master); master.connect(analyser);

    chain = { ctx, preamp, eq, bass, treble, mix, dry, wet, convolver, pan, compressor, master, reverbMode: null };
    apply();
  }

  function apply() {
    audio.defaultPlaybackRate = st.speed;
    audio.playbackRate = st.speed;
    audio.preservesPitch = audio.webkitPreservesPitch = st.pitchLock;
    if (!chain) return;
    const { ctx } = chain;
    const set = (param, value) => param.setTargetAtTime(value, ctx.currentTime, 0.02);

    set(chain.preamp.gain, dbToGain(st.preamp));
    chain.eq.forEach((filter, i) => set(filter.gain, st.gains[i]));
    set(chain.bass.gain, st.bass);
    set(chain.treble.gain, st.treble);

    const k = st.width / 100;
    const a = (1 + k) / 2;
    const b = (1 - k) / 2;
    set(chain.mix.ll.gain, a); set(chain.mix.rr.gain, a);
    set(chain.mix.rl.gain, b); set(chain.mix.lr.gain, b);

    if (chain.pan.pan) set(chain.pan.pan, st.balance / 100);

    const reverb = REVERBS[st.reverb];
    if (st.reverb !== chain.reverbMode) {
      chain.reverbMode = st.reverb;
      if (reverb) chain.convolver.buffer = impulse(ctx, reverb.seconds, reverb.decay);
    }
    set(chain.wet.gain, reverb ? reverb.wet : 0);
    set(chain.dry.gain, reverb ? 1 - reverb.wet * 0.5 : 1);

    // Leveling for quiet and loud songs, and a limiter that protects the speakers when boosted
    const c = chain.compressor;
    if (st.loud) {
      c.threshold.value = -24; c.knee.value = 30; c.ratio.value = 4; c.attack.value = 0.01; c.release.value = 0.25;
    } else if (st.boost > 100 || st.preamp > 3) {
      c.threshold.value = -4; c.knee.value = 0; c.ratio.value = 20; c.attack.value = 0.003; c.release.value = 0.2;
    } else {
      c.threshold.value = 0; c.knee.value = 0; c.ratio.value = 1;
    }
    set(chain.master.gain, st.boost / 100);
  }

  const previousVisualizer = setupVisualizer;
  setupVisualizer = function () { previousVisualizer(); build(); };
  audio.addEventListener('loadstart', () => { audio.defaultPlaybackRate = st.speed; audio.playbackRate = st.speed; });

  /* ---------- A-B repeat ---------- */
  const loop = { a: null, b: null };
  audio.addEventListener('timeupdate', () => {
    if (loop.a !== null && loop.b !== null && audio.currentTime >= loop.b) audio.currentTime = loop.a;
  });
  audio.addEventListener('loadstart', () => { loop.a = loop.b = null; });

  /* ---------- Screen ---------- */
  document.head.append(el('style', '', `
    .studio { width: min(560px, 100%); max-height: 90vh; overflow: auto; text-align: start; }
    .studio-tabs { display: flex; gap: 6px; margin: 8px 0 14px; }
    .studio-tabs button { flex: 1; min-height: 44px; border: 0; border-radius: 999px; background: rgba(255,255,255,.07); color: inherit; font: inherit; cursor: pointer; }
    .studio-tabs button.on { background: linear-gradient(120deg, #d94141, #8c1c24); color: #fff; font-weight: 700; }
    .studio-chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 8px; scrollbar-width: none; }
    .studio-chips::-webkit-scrollbar { display: none; }
    .studio-chips button { flex: none; min-height: 40px; padding: 0 14px; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; background: rgba(255,255,255,.05); color: inherit; font: inherit; font-size: 13px; cursor: pointer; }
    .studio-chips button.on { background: #cc3333; border-color: #cc3333; color: #fff; }
    .eq-grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 2px; direction: ltr; margin: 12px 0; }
    .eq-col { display: grid; justify-items: center; gap: 6px; font-size: 10px; }
    .eq-wrap { position: relative; width: 30px; height: 150px; }
    .eq-wrap input { position: absolute; left: 50%; top: 50%; width: 150px; height: 30px; margin: 0; transform: translate(-50%, -50%) rotate(-90deg); accent-color: #ff6b6b; }
    .eq-col small { opacity: .7; }
    .studio-row { display: grid; gap: 4px; margin: 14px 0; }
    .studio-row label { display: flex; justify-content: space-between; font-size: 13px; }
    .studio-row input[type=range] { width: 100%; accent-color: #ff6b6b; }
    .studio-row small { opacity: .65; }
    .studio-toggle { display: flex; justify-content: space-between; align-items: center; min-height: 48px; margin: 8px 0; }
    .studio-toggle input { width: 22px; height: 22px; accent-color: #ff6b6b; }
    .studio-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
    .studio-actions button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 999px; background: rgba(255,255,255,.1); color: inherit; font: inherit; cursor: pointer; }
  `));

  const fmt = (seconds) => (seconds === null ? '—' : formatTime(seconds));

  function openStudio(startTab = 'eq') {
    const wrap = el('div', 'nova-access');
    const card = el('div', 'nova-access-card studio');
    card.append(el('h2', '', 'استودیوی صدا'));
    const tabs = el('div', 'studio-tabs');
    const body = el('div');
    const close = () => wrap.remove();
    const panels = { eq: panelEq, fx: panelEffects, play: panelPlayback };
    const titles = { eq: 'اکولایزر', fx: 'جلوه‌ها', play: 'پخش' };
    const show = (key) => {
      [...tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.key === key));
      body.textContent = '';
      panels[key](body);
    };
    Object.keys(titles).forEach((key) => {
      const b = el('button', '', titles[key]);
      b.type = 'button'; b.dataset.key = key; b.onclick = () => show(key);
      tabs.append(b);
    });

    const footer = el('div', 'studio-actions');
    const reset = el('button', '', 'بازنشانی همه');
    reset.type = 'button';
    reset.onclick = () => { st = defaults(); apply(); save(); show(tabs.querySelector('.on').dataset.key); };
    const done = el('button', 'nova-access-skip', 'بستن');
    done.type = 'button'; done.onclick = close;
    footer.append(reset, done);

    card.append(tabs, body, footer);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.append(card);
    document.body.append(wrap);
    if (!audioContext) notify('ابتدا یک آهنگ پخش کن تا تغییرات صدا فعال شوند.');
    show(startTab);
  }

  function slider(parent, label, key, min, max, step, format) {
    const row = el('div', 'studio-row');
    const head = el('label');
    const name = el('span'); name.textContent = label;
    const value = el('span'); value.textContent = format(st[key]);
    head.append(name, value);
    const input = el('input');
    input.type = 'range'; input.min = min; input.max = max; input.step = step; input.value = st[key];
    input.oninput = () => { st[key] = Number(input.value); value.textContent = format(st[key]); apply(); save(); };
    row.append(head, input);
    parent.append(row);
    return row;
  }

  function chips(parent, names, current, onPick) {
    const row = el('div', 'studio-chips');
    names.forEach((name) => {
      const b = el('button', name === current ? 'on' : '');
      b.type = 'button'; b.textContent = name;
      b.onclick = () => { [...row.children].forEach((c) => c.classList.toggle('on', c === b)); onPick(name); };
      row.append(b);
    });
    parent.append(row);
  }

  function panelEq(body) {
    chips(body, Object.keys(PRESETS), st.preset, (name) => {
      st.preset = name; st.gains = [...PRESETS[name]];
      body.querySelectorAll('.eq-wrap input').forEach((input, i) => { input.value = st.gains[i]; input.nextSibling && (input.parentElement.nextSibling.textContent = st.gains[i] + ''); });
      apply(); save();
    });

    const grid = el('div', 'eq-grid');
    FREQS.forEach((f, i) => {
      const col = el('div', 'eq-col');
      const wrapper = el('div', 'eq-wrap');
      const input = el('input');
      input.type = 'range'; input.min = -12; input.max = 12; input.step = 1; input.value = st.gains[i];
      const gain = el('small'); gain.textContent = st.gains[i];
      input.oninput = () => { st.gains[i] = Number(input.value); gain.textContent = st.gains[i]; st.preset = 'سفارشی'; apply(); save(); };
      wrapper.append(input);
      col.append(wrapper, gain, el('span', '', LABELS[i]));
      grid.append(col);
    });
    body.append(grid);
    slider(body, 'بلندی کلی (پیش‌تقویت)', 'preamp', -12, 12, 1, (v) => (v > 0 ? '+' : '') + v + ' dB');
  }

  function panelEffects(body) {
    slider(body, 'تقویت صدا (بالاتر از ۱۰۰٪)', 'boost', 100, 300, 5, (v) => v + '٪')
      .append(el('small', '', 'برای آهنگ‌های کم‌صدا. بالای ۱۰۰٪ یک محدودکننده از خرابی صدا جلوگیری می‌کند.'));
    slider(body, 'بم (Bass)', 'bass', 0, 12, 1, (v) => '+' + v + ' dB');
    slider(body, 'زیر (Treble)', 'treble', 0, 8, 1, (v) => '+' + v + ' dB');
    slider(body, 'پهنای استریو', 'width', 0, 200, 5, (v) => (v === 0 ? 'تک‌کاناله (Mono)' : v + '٪'))
      .append(el('small', '', '۰٪ یعنی مونو؛ بیشتر از ۱۰۰٪ صدا را گشادتر می‌کند.'));
    slider(body, 'توازن چپ و راست', 'balance', -100, 100, 5, (v) => (v === 0 ? 'مرکز' : v < 0 ? 'چپ ' + -v + '٪' : 'راست ' + v + '٪'));

    body.append(el('div', 'studio-row', '<label><span>فضا (ریورب)</span></label>'));
    chips(body, Object.keys(REVERBS), st.reverb, (name) => { st.reverb = name; apply(); save(); });

    const toggle = el('label', 'studio-toggle');
    toggle.innerHTML = '<span>یکسان‌سازی بلندی صدا<br><small style="opacity:.65">آهنگ‌های کم‌صدا و پرصدا را به هم نزدیک می‌کند</small></span><input type="checkbox">';
    const box = toggle.querySelector('input');
    box.checked = st.loud;
    box.onchange = () => { st.loud = box.checked; apply(); save(); };
    body.append(toggle);
  }

  function panelPlayback(body) {
    slider(body, 'سرعت پخش', 'speed', 0.5, 2, 0.05, (v) => '×' + v.toFixed(2));
    const speedInput = body.querySelector('input[type=range]');
    const speedLabel = body.querySelector('.studio-row label span:last-child');
    const quick = el('div', 'studio-chips');
    [0.75, 1, 1.25, 1.5, 2].forEach((v) => {
      const b = el('button', '', '×' + v);
      b.type = 'button';
      b.onclick = () => { st.speed = v; speedInput.value = v; speedLabel.textContent = '×' + v.toFixed(2); apply(); save(); };
      quick.append(b);
    });
    body.append(quick);

    const lock = el('label', 'studio-toggle');
    lock.innerHTML = '<span>حفظ زیر و بمی صدا<br><small style="opacity:.65">با تغییر سرعت، صدا نازک یا بم‌تر نمی‌شود</small></span><input type="checkbox">';
    const lockBox = lock.querySelector('input');
    lockBox.checked = st.pitchLock;
    lockBox.onchange = () => { st.pitchLock = lockBox.checked; apply(); save(); };
    body.append(lock);

    body.append(el('div', 'studio-row', '<label><span>تکرار بازه (A–B)</span><span class="ab"></span></label><small>برای تمرین یا یادگیری یک بخش از آهنگ.</small>'));
    const label = body.querySelector('.ab');
    const refresh = () => { label.textContent = `${fmt(loop.a)} → ${fmt(loop.b)}`; };
    const actions = el('div', 'studio-actions');
    const add = (text, fn) => { const b = el('button', '', text); b.type = 'button'; b.onclick = () => { fn(); refresh(); }; actions.append(b); };
    add('A از اینجا', () => { loop.a = audio.currentTime; if (loop.b !== null && loop.b <= loop.a) loop.b = null; });
    add('B تا اینجا', () => { if (loop.a !== null && audio.currentTime > loop.a) loop.b = audio.currentTime; else notify('ابتدا نقطهٔ A را به‌ترتیب قبل از B بگذار.'); });
    add('پاک کردن', () => { loop.a = loop.b = null; });
    body.append(actions);
    refresh();
  }

  /* ---------- Button in the full-screen player ---------- */
  const tools = document.querySelector('.expanded-track-actions');
  tools?.querySelectorAll('button').forEach((b) => {
    // The simple equalizer and speed buttons from nova-spotify.js are replaced by the studio
    if (/اکولایزر/.test(b.textContent) || /^\s*×[\d.]+\s*$/.test(b.textContent)) b.hidden = true;
  });
  const studioButton = el('button', 'lyrics-button', `<svg viewBox='0 0 24 24' width='16' height='16' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' aria-hidden='true'><path d='M5 4v16M12 4v16M19 4v16M3 9h4M10 14h4M17 8h4'/></svg> استودیوی صدا`);
  studioButton.type = 'button';
  studioButton.onclick = () => openStudio();
  tools?.prepend(studioButton);

  /* ---------- Saved settings ---------- */
  (async () => {
    for (let i = 0; i < 40 && !db; i++) await new Promise((r) => setTimeout(r, 250));
    if (!db) return;
    const all = await storeRecord('settings', 'readonly', (s) => s.getAll());
    const saved = all.find((r) => r.key === 'studio')?.value;
    if (saved) st = { ...defaults(), ...saved, gains: Array.isArray(saved.gains) && saved.gains.length === 10 ? saved.gains : defaults().gains };
    apply();
  })();
})();
