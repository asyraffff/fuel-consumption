(() => {
  // Must match <meta name="app-version"> in index.html and VERSION in sw.js (tests/version.test.js checks).
  const APP_VERSION = 'fuellog-v22';
  // Right after an update, the browser can still hand out an older index.html from its cache while this file is new.
  // The page then lacks parts this code needs, so fetch the new page and reload (once).
  const reloadKey = 'fuelLogReloaded';
  const flag = { get: () => { try { return sessionStorage.getItem(reloadKey); } catch { return '1'; } }, set: v => { try { v ? sessionStorage.setItem(reloadKey, v) : sessionStorage.removeItem(reloadKey); } catch {} } };
  if (document.querySelector('meta[name="app-version"]')?.content !== APP_VERSION) {
    if (!flag.get()) { flag.set('1'); fetch('./', { cache: 'reload' }).catch(() => {}).finally(() => location.reload()); return; }
  } else flag.set(null);
  // Same for js/core.js and js/i18n.js: load the ones this version needs (bypassing the cache) and start again.
  const need = [!window.FuelCore && 'js/core.js', !window.FUEL_LOG_MS?.trMS && 'js/i18n.js'].filter(Boolean);
  if (need.length) {
    if (window.__fuelLogRetried) { console.error('Fuel Log: could not load ' + need.join(', ')); return; }
    window.__fuelLogRetried = true;
    const v = '?v=' + Date.now(), add = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src + v; s.onload = ok; s.onerror = no; document.head.append(s); });
    Promise.all(need.map(add)).then(() => add('js/app.js')).catch(() => console.error('Fuel Log: could not load ' + need.join(', ')));
    return;
  }
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const KEY = 'fuellog.v1', SKEY = 'fuellog.settings.v1';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('Could not save: storage full or blocked'); } };

  let entries = load(KEY, []);
  const CKEY = 'fuellog.costs.v1';
  let costs = load(CKEY, []); // other car costs: { id, vehicleId, date, cat, amount, odo, note, done: [reminder ids] }
  let settings = Object.assign({ unit: 'kmpl', period: 'all', theme: 'auto' }, load(SKEY, {}));
  const saveSettings = () => save(SKEY, settings);

  /* ---------- language: English or Bahasa Melayu ----------
     The app is written in English. In Malay mode every piece of text the app puts on screen is translated as it appears:
     exact phrases first, then patterns for text with numbers and dates in it. Dates use the Malay locale directly. */
  const LANG = settings.lang || (/^ms\b/i.test(navigator.language || '') ? 'ms' : 'en');
  const LOC = LANG === 'ms' ? 'ms-MY' : 'en-MY';
  document.documentElement.lang = LANG;
  const { MS, RULES, SAME, tw, trMS } = window.FUEL_LOG_MS;
  const FC = window.FuelCore;
  const T = t => LANG === 'ms' ? trMS(String(t)) : t;
  /* Translation check: open the app with ?i18n=check in Malay mode and use it; every piece of text that had no
     translation is collected. Then run fuelLogMissing() in the browser console for the list to add to js/i18n.js. */
  const I18N_CHECK = LANG === 'ms' && /[?&]i18n=check\b/.test(location.search);
  const made = new Set(), missing = new Map();
  const seen = (en, ms) => { if (!I18N_CHECK) return; const s = String(ms).replace(/<[^>]*>/g, '\n'); s.split('\n').forEach(x => x.trim() && made.add(x.trim())); };
  // Only text with common English words in it is reported, so dates, numbers and names (already fine) don't clutter the list.
  const EN = new Set(('the and your you for with from this that these those what when where which will would should could can not no yet ' +
    'is are was were be been has have had it its of to in on at by as or if than then there here about after before more less each every ' +
    'once times left last next fill fills fill-up fill-ups tank spent cost costs saved price prices month months year years day days ago week ' +
    'add edit delete share update save saved back up log logged enter set see show change better worse usual average more trip people town').split(' '));
  const miss = (t, where) => {
    const k = t.trim();
    if (!I18N_CHECK || !k || made.has(k) || SAME.has(k)) return;
    if (k.toLowerCase().split(/[^a-z-]+/).some(w => EN.has(w))) missing.set(k, where);
  };
  if (I18N_CHECK) {
    window.fuelLogMissing = () => { const list = [...missing].map(([text, where]) => ({ text, where })); console.table(list); return list.map(x => x.text); };
    console.info('Translation check on: use the app, then run fuelLogMissing() to list text with no Malay translation.');
  }
  const L2 = (en, ms) => { if (LANG !== 'ms') return en; seen(en, ms); return ms; }; // for new sentences written in both languages directly
  if (LANG === 'ms') {
    const ATTRS = ['placeholder', 'aria-label', 'title'];
    const skip = n => n.parentElement?.closest('script, style, [lang="en"], [translate="no"]');
    const doText = n => {
      if (skip(n)) return;
      const t = trMS(n.data);
      if (t !== n.data) { if (I18N_CHECK) made.add(t.trim()); n.data = t; }
      else miss(n.data, n.parentElement?.closest('[id]')?.id || n.parentElement?.tagName);
    };
    const doEl = el => ATTRS.forEach(a => {
      const v = el.getAttribute?.(a); if (!v) return;
      const t = trMS(v);
      if (t !== v) { if (I18N_CHECK) made.add(t.trim()); el.setAttribute(a, t); } else miss(v, a + ' of #' + (el.id || el.tagName));
    });
    const walk = root => {
      if (root.nodeType === 3) return doText(root);
      if (root.nodeType !== 1) return;
      doEl(root); root.querySelectorAll('[placeholder],[aria-label],[title]').forEach(doEl);
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (w.nextNode()) doText(w.currentNode);
    };
    walk(document.body);
    new MutationObserver(ms => ms.forEach(m => {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doEl(m.target);
      else m.addedNodes.forEach(walk);
    })).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    const ask = window.confirm.bind(window); window.confirm = m => { const t = T(m); if (t === m) miss(m, 'confirm'); return ask(t); };
  }
  // BUDI95 (Malaysia): RON95 at RM1.99/L up to a monthly quota per person (300 L since 1 Sep 2026; e-hailing 800 L).
  settings.budi = Object.assign({ on: true, quota: 300, price: 1.99, market: 3.87 }, settings.budi || {});
  const newVehicle = (name, extra = {}) => ({ id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, tank: '', budget: '', lastType: 'RON95', lastStation: '', ...extra });
  // Older versions had one vehicle with settings at the top level: turn that into the first vehicle.
  if (!Array.isArray(settings.vehicles) || !settings.vehicles.length) {
    const v = newVehicle('My car', { tank: settings.tank || '', lastType: settings.lastType || 'RON95', lastStation: settings.lastStation || '' });
    settings.vehicles = [v]; settings.current = v.id;
  }
  delete settings.tank; delete settings.lastType; delete settings.lastStation;
  if (!settings.vehicles.some(v => v.id === settings.current)) settings.current = settings.vehicles[0].id;
  const veh = () => settings.vehicles.find(v => v.id === settings.current);
  const mine = () => entries.filter(x => x.vehicleId === settings.current);
  function adoptOrphans() { // entries without a known vehicle go to the current one
    let changed = false;
    entries.forEach(x => { if (!settings.vehicles.some(v => v.id === x.vehicleId)) { x.vehicleId = settings.current; changed = true; } });
    if (changed) save(KEY, entries);
  }
  adoptOrphans(); saveSettings();
  let pendingThumb = null;

  const rm = n => 'RM ' + (+n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (n, d = 1) => (n == null || !isFinite(n)) ? '–' : n.toLocaleString('en-MY', { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtDate = s => new Date(s + 'T00:00').toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtDay = s => new Date(s + 'T00:00').toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' });
  const localISO = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const today = () => localISO(new Date());
  const daysAgo = s => { const n = Math.round((new Date(today() + 'T00:00') - new Date(s + 'T00:00')) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; };
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toast = (msg, label, fn) => {
    const t = $('#toast'); t.textContent = msg; t.classList.toggle('action', !!label);
    if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.classList.remove('show', 'action'); fn(); }; t.append(b); }
    t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show', 'action'), label ? 6000 : 2200);
  };

  /* ---------- receipt photo store (IndexedDB) ---------- */
  const idb = (() => {
    let p;
    const open = () => p ??= new Promise((res, rej) => {
      const r = indexedDB.open('fuellog', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('receipts');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
      const t = db.transaction('receipts', mode), r = fn(t.objectStore('receipts'));
      t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error);
    }));
    return {
      get: id => tx('readonly', s => s.get(id)), keys: () => tx('readonly', s => s.getAllKeys()),
      put: (id, v) => tx('readwrite', s => s.put(v, id)), del: id => tx('readwrite', s => s.delete(id)), clear: () => tx('readwrite', s => s.clear())
    };
  })();
  async function tidyPhotos() {
    try {
      let moved = false;
      for (const x of entries) if (x.thumb) { await idb.put(x.id, x.thumb); delete x.thumb; x.hasReceipt = true; moved = true; }
      if (moved) save(KEY, entries);
      const ids = new Set(entries.map(x => x.id));
      for (const k of await idb.keys()) if (!ids.has(k)) await idb.del(k);
    } catch (e) { console.warn('photo store unavailable', e); }
  }
  navigator.storage?.persist?.().catch(() => {});
  async function showReceipt(src, title) {
    if (!src) { toast('Receipt photo not found'); return; }
    $('#receiptDlgImg').src = src; $('#receiptDlgTitle').textContent = title; $('#receiptDlg').showModal();
  }
  const dlg = $('#receiptDlg');
  $('#receiptDlgClose').onclick = () => dlg.close();
  dlg.onclick = e => { if (e.target === dlg) dlg.close(); };

  /* ---------- navigation ---------- */
  let view = 'home';
  function go(v, push = true) {
    if (v === view && push) return;
    view = v;
    ['home', 'stats', 'history', 'add', 'settings'].forEach(n => $('#view-' + n).hidden = n !== v);
    $$('.bottom .nav').forEach(b => b.dataset.go === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    const sub = v === 'add'; document.body.classList.toggle('sub', sub); $('#backBtn').hidden = !sub;
    if (v !== 'home') $('#savedNote').hidden = true;
    renderTitle();
    if (v === 'home') renderHome();
    if (v === 'stats') renderStats();
    if (v === 'history') renderHistory();
    if (v === 'settings') renderSettings();
    if (push) history.pushState({ v, d: ++depth }, '');
    window.scrollTo(0, 0);
  }
  function renderTitle() {
    const multi = settings.vehicles.length > 1;
    $('#topTitle').innerHTML = view === 'add' ? ($('#f-id').value ? 'Edit fill-up' : 'Isi minyak' + (multi ? ` <small class="sub">· ${esc(veh().name)}</small>` : ''))
            : multi ? `<button class="vehbtn" id="vehBtn" aria-haspopup="dialog"><img src="icons/icon.svg" alt="">${esc(veh().name)}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>`
      : { stats: 'Stats', history: 'History', settings: 'Settings' }[view] || '<img src="icons/icon.svg" alt="">Fuel Log';
  }
  function switchVehicle(id) {
    settings.current = id; saveSettings(); resetForm(); $('#savedNote').hidden = true;
    renderTitle(); refreshView();
  }
  const vehDlg = $('#vehDlg');
  document.addEventListener('click', e => {
    if (e.target.closest('#vehBtn')) {
      $('#vehList').innerHTML = settings.vehicles.map(v => {
        const n = entries.filter(x => x.vehicleId === v.id).length;
        return `<button type="button" data-veh="${esc(v.id)}" aria-pressed="${v.id === settings.current}"><b>${esc(v.name)}</b><span>${n} fill-up${n === 1 ? '' : 's'}</span></button>`;
      }).join('');
      vehDlg.showModal();
    }
    const vb = e.target.closest('[data-veh]');
    if (vb) { vehDlg.close(); switchVehicle(vb.dataset.veh); }
  });
  vehDlg.onclick = e => { if (e.target === vehDlg) vehDlg.close(); };
  $('#vehManage').onclick = () => { vehDlg.close(); openSettings('vehicle'); };
  function openSettings(id) { go('settings'); const d = $('#set-' + id); d.open = true; d.scrollIntoView({ block: 'nearest' }); }
  // depth = how many screens this page has pushed, so Back never jumps to a stale entry from before a reload
  let depth = 0;
  const back = () => depth > 0 ? history.back() : go('home');
  window.addEventListener('popstate', e => { depth = e.state?.d || 0; go(e.state?.v || 'home', false); });
  history.replaceState({ v: 'home', d: 0 }, '');
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    if (b.dataset.go === 'add') { resetForm(); $('#savedNote').hidden = true; autoStation(); }
    go(b.dataset.go);
    if (b.dataset.go === 'add') F('total').focus({ preventScroll: true }); // straight to typing the amount
  });
  $('#backBtn').onclick = () => back();

  /* ---------- fill-up form ---------- */
  const F = id => $('#f-' + id);
  const gauge = { before: null, after: 100 };
  // Gauge readings are stored as a percentage; the picker shows the vehicle's own dashboard marks (8 steps by default).
  const steps = () => +veh().gaugeSteps || 8;
  const toIdx = v => Math.round(v / 100 * steps());
  const tickKind = (i, n) => (i === 0 || i === n || 2 * i === n) ? 'l' : (n % 4 === 0 && (4 * i === n || 4 * i === 3 * n)) ? 'm' : '';
  function buildMeters() {
    const n = steps();
    $$('.meter').forEach(m => {
      m.style.setProperty('--n', n + 1);
      m.innerHTML = Array.from({ length: n + 1 }, (_, i) =>
        `<button type="button" role="radio" data-i="${i}" aria-label="${i === 0 ? 'Empty, 0' : i === n ? 'Full, 1' : `${i} of ${n} marks`}">` +
        `<span class="tk ${tickKind(i, n)}"></span><span class="lb">${i === 0 ? '0' : i === n ? '1' : 2 * i === n ? '½' : ''}</span></button>`).join('');
    });
    setGauge('before', gauge.before); setGauge('after', gauge.after);
  }
  function setGauge(k, v) {
    gauge[k] = v;
    const n = steps(), idx = v == null ? null : toIdx(v);
    $$(`.meter[data-g="${k}"] button`).forEach(b => {
      const i = +b.dataset.i;
      b.classList.toggle('on', idx != null && i <= idx); b.classList.toggle('cur', i === idx); b.setAttribute('aria-checked', i === idx);
    });
    const h = $('#h-' + k);
    h.className = v == null && k === 'before' ? 'warn' : '';
    h.textContent = v == null ? 'Not recorded' : idx === n ? 'Full' : idx === 0 ? 'Empty' : `${idx} of ${n} marks`;
    if (k === 'before') $('#meterHint').hidden = v != null;
  }
  const buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };
  $$('.meter').forEach(m => {
    const k = m.dataset.g; let from = null, slid = false;
    m.onpointerdown = e => { from = e.clientX; slid = false; };
    m.onpointermove = e => {
      if (from == null || !(e.buttons & 1) || (!slid && Math.abs(e.clientX - from) < 8)) return;
      slid = true; m.setPointerCapture(e.pointerId);
      const r = m.getBoundingClientRect(), n = steps(), i = Math.max(0, Math.min(n, Math.floor((e.clientX - r.left) / r.width * (n + 1))));
      if (gauge[k] == null || toIdx(gauge[k]) !== i) { setGauge(k, Math.round(i / n * 1000) / 10); buzz(5); }
    };
    m.onpointerup = m.onpointercancel = () => { from = null; };
    m.onclick = e => {
      const b = e.target.closest('button'); if (slid) { slid = false; return; } if (!b) return;
      const i = +b.dataset.i;
      setGauge(k, gauge[k] != null && toIdx(gauge[k]) === i ? null : Math.round(i / steps() * 1000) / 10); buzz(5); // tap again to clear
    };
  });
  // One-tap amounts: the round figures you usually pay
  function renderAmounts() {
    $('#amtPills').innerHTML = FC.usualAmounts(sorted()).map(v => `<button type="button" data-amt="${v}" aria-pressed="${+F('total').value === v}">RM ${v}</button>`).join('');
  }
  $('#amtPills').onclick = e => {
    const b = e.target.closest('[data-amt]'); if (!b) return;
    F('total').value = (+b.dataset.amt).toFixed(2); F('total').dispatchEvent(new Event('input', { bubbles: true })); buzz(8);
    if (!F('odo').value) F('odo').focus({ preventScroll: true });
  };
  F('total').addEventListener('input', () => $$('#amtPills button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.amt === +F('total').value)));
  F('total').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); F('odo').focus(); } });

  // fill any two of total / litres / price
  let lastEdited = [];
  ['total', 'litres', 'price'].forEach(k => F(k).addEventListener('input', () => {
    lastEdited = [k, ...lastEdited.filter(x => x !== k)].slice(0, 2);
    if (lastEdited.length < 2) return;
    const target = ['total', 'litres', 'price'].find(x => !lastEdited.includes(x));
    const t = +F('total').value, l = +F('litres').value, p = +F('price').value;
    if (target === 'total' && l && p) F('total').value = (l * p).toFixed(2);
    if (target === 'litres' && t && p) F('litres').value = (t / p).toFixed(3);
    if (target === 'price' && t && l) F('price').value = (t / l).toFixed(3);
  }));

  // ---- BUDI95 ----
  const budiPrice = () => +settings.budi.price || 1.99;
  const isBudi = x => FC.isBudiEntry(x, budiPrice());
  const budiUsed = (monthKey, exceptId) => FC.budiUsedIn(entries, monthKey, budiPrice(), exceptId);
  const budiLeft = (monthKey, exceptId) => Math.max(0, (+settings.budi.quota || 0) - budiUsed(monthKey, exceptId));
  function updateBudiRow() {
    const show = settings.budi.on && F('type').value === 'RON95';
    $('#budiRow').hidden = !show;
    if (!show) return;
    $('#budiPriceLbl').textContent = num(budiPrice(), 2);
    const left = budiLeft((F('date').value || today()).slice(0, 7), F('id').value), l = +F('litres').value || 0, h = $('#budiQuotaHint');
    h.classList.remove('warn');
    if (F('budi').checked && l > left + 0.05) { h.textContent = `Only ${num(left, 1)} L of quota left this month`; h.classList.add('warn'); }
    else h.textContent = `${num(left, 0)} L of ${num(+settings.budi.quota, 0)} L quota left this month`;
  }
  // Ticking BUDI95 fills in the subsidised price; unticking puts in the normal price.
  F('budi').addEventListener('change', () => {
    const p = F('budi').checked ? budiPrice() : +settings.budi.market;
    if (p) { F('price').value = p.toFixed(2); F('price').dispatchEvent(new Event('input', { bubbles: true })); }
    updateBudiRow();
  });
  F('price').addEventListener('input', () => { if (!$('#budiRow').hidden) F('budi').checked = Math.abs(+F('price').value - budiPrice()) < 0.006; updateBudiRow(); });
  ['litres', 'total'].forEach(k => F(k).addEventListener('input', updateBudiRow));
  ['type', 'date'].forEach(k => F(k).addEventListener('change', updateBudiRow));

  const sorted = () => mine().sort((a, b) => a.date.localeCompare(b.date) || a.odo - b.odo);
  const prevOf = (date, id) => sorted().filter(x => x.id !== id && x.date <= date).at(-1);

  function odoHint() {
    const prev = prevOf(F('date').value || today(), F('id').value), v = +F('odo').value, h = $('#odoHint');
    h.classList.remove('warn');
    if (!prev) { h.textContent = ''; return; }
    if (!v) { h.textContent = `Last fill-up: ${num(prev.odo, 0)} km (${daysAgo(prev.date)})`; return; }
    const d = v - prev.odo;
    if (d <= 0) { h.textContent = `Lower than your last fill-up (${num(prev.odo, 0)} km). Check for a typo.`; h.classList.add('warn'); }
    else if (d > 2000) { h.textContent = `+${num(d, 0)} km since last fill-up. That's a lot, check for a typo.`; h.classList.add('warn'); }
    else h.textContent = `+${num(d, 0)} km since your last fill-up`;
  }
  F('odo').addEventListener('input', odoHint);

  const syncTypePills = () => $$('#typePills button').forEach(b => b.setAttribute('aria-checked', b.dataset.v === F('type').value));
  $('#typePills').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    F('type').value = b.dataset.v; F('type').dispatchEvent(new Event('change'));
  };
  function moreSummary() {
    syncTypePills();
    const bits = [F('date').value === today() ? 'Today' : fmtDate(F('date').value), F('type').value];
    if (F('station').value.trim()) bits.push(F('station').value.trim());
    if (F('missed').checked) bits.push('after missed fill-up');
    $('#moreSummary').textContent = '· ' + bits.join(' · ');
  }
  ['date', 'type', 'station', 'missed'].forEach(k => F(k).addEventListener(k === 'station' ? 'input' : 'change', () => { moreSummary(); if (k === 'date') odoHint(); }));

  // Last price paid for a fuel type (any vehicle, since pump prices are the same), newest first.
  const lastPriceOf = type => entries.filter(x => x.type === type && x.price > 0 && !(type === 'RON95' && isBudi(x)))
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.price;
  // Put a sensible RM/litre in for the chosen fuel: BUDI95 price while there's quota, otherwise what you paid last time.
  // This week's pump price from data.gov.my, if we have a recent one
  const officialPrice = type => {
    const pr = settings.prices; if (!pr || daysSince(pr.date) > 21) return null;
    return { RON95: pr.ron95, RON97: pr.ron97, Diesel: pr.diesel }[type] || null;
  };
  function prefillPrice() {
    const type = F('type').value, budiOk = settings.budi.on && type === 'RON95';
    let p = null;
    F('budi').checked = false;
    if (budiOk && budiLeft((F('date').value || today()).slice(0, 7), F('id').value) > 0) { p = budiPrice(); F('budi').checked = true; }
    else if (budiOk && +settings.budi.market) p = +settings.budi.market;
    else p = officialPrice(type) || lastPriceOf(type) || null;
    if (!p) {
      // No price known for this fuel: clear it, and whatever was worked out from the old price.
      if (!F('price').value) return;
      const computed = ['total', 'litres', 'price'].find(x => !lastEdited.includes(x));
      if (lastEdited.length === 2 && computed !== 'price') F(computed).value = '';
      F('price').value = ''; lastEdited = lastEdited.filter(k => k !== 'price');
      return;
    }
    F('price').value = (+p).toFixed(2);
    if (F('total').value || F('litres').value) F('price').dispatchEvent(new Event('input', { bubbles: true }));
    else lastEdited = ['price'];
  }
  F('type').addEventListener('change', () => { if (!F('id').value) prefillPrice(); updateBudiRow(); });

  /* Petrol stations: the full list of Malaysian stations (OpenStreetMap) is loaded from stations.json when first needed.
     Searching and "near me" both run on the phone: your location is never sent anywhere. */
  let stations = null, stationsP = null, here = null;
  const loadStations = () => stationsP ||= fetch('stations.json').then(r => r.json()).then(d => {
    stations = d.stations.map(([lat, lon, brand, name, street, area, town]) => {
      const title = brand || name || town || 'Petrol station';
      const sub = [...new Set([brand ? name : '', street, area, town].filter(Boolean).map(x => x.trim()))]
        .filter((x, i, a) => !a.slice(0, i).some(y => y.toLowerCase() === x.toLowerCase())).join(', ');
      const short = [brand, name || street || area || town].filter(Boolean).join(' ');
      return { lat, lon, title, sub, short, area: (area || '').trim(), town: (town || '').trim(), hay: [brand, name, street, area, town].join(' ').toLowerCase() };
    });
    return stations;
  }).catch(e => { stationsP = null; throw e; });
  const distKm = FC.distKm;
  const fmtKm = d => d < 1 ? Math.round(d * 1000 / 10) * 10 + ' m' : num(d, d < 10 ? 1 : 0) + ' km';
  const getHere = (maxAge = 120000) => new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('no geolocation'));
    navigator.geolocation.getCurrentPosition(p => { here = { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() }; ok(here); }, no,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: maxAge });
  });
  const sugRow = (st, d) => `<button type="button" role="option" data-short="${esc(st.short)}"><b>${esc(st.title)}</b>${d != null ? `<span class="d">${fmtKm(d)}</span>` : ''}<small>${esc(st.sub)}</small></button>`;
  let sugMode = null; // 'near' | 'search' | null
  function showSug(html) { $('#stationSug').innerHTML = html && html.includes('<button') ? html + '<div class="h" style="padding:6px 12px 8px">© OpenStreetMap contributors</div>' : html; }
  function nearList() {
    const list = stations.map(st => [st, distKm(here, st)]).sort((a, b) => a[1] - b[1]).slice(0, 5);
    return `<div class="h">${L2('Nearest to you', 'Paling dekat dengan anda')}</div>` + list.map(([st, d]) => sugRow(st, d)).join('');
  }
  async function searchStations() {
    const q = F('station').value.trim().toLowerCase();
    if (q.length < 2) { if (sugMode === 'search') { sugMode = null; showSug(''); } return; }
    try { await loadStations(); } catch { showSug(`<div class="msg">${L2('Station list not available offline yet. Type the name instead.', 'Senarai stesen belum ada di luar talian. Taip nama stesen.')}</div>`); return; }
    if (F('station').value.trim().toLowerCase() !== q) return; // typed on
    const words = q.split(/\s+/);
    let hits = stations.filter(st => words.every(w => st.hay.includes(w)));
    const withD = hits.map(st => [st, here ? distKm(here, st) : null]);
    if (here) withD.sort((a, b) => a[1] - b[1]);
    sugMode = 'search';
    showSug(withD.length ? withD.slice(0, 6).map(([st, d]) => sugRow(st, d)).join('')
      : `<div class="msg">${L2('No station found. You can keep what you typed.', 'Tiada stesen dijumpai. Anda boleh guna apa yang ditaip.')}</div>`);
  }
  let searchT;
  F('station').addEventListener('input', () => { $('#stationHint').hidden = true; clearTimeout(searchT); searchT = setTimeout(searchStations, 120); });
  F('station').addEventListener('focus', () => loadStations().catch(() => {}));
  $('#stationSug').onclick = e => {
    const b = e.target.closest('button[data-short]'); if (!b) return;
    F('station').value = b.dataset.short; F('station').dispatchEvent(new Event('input')); clearTimeout(searchT);
    sugMode = null; showSug(''); renderStations(); moreSummary();
  };
  $('#nearBtn').onclick = async () => {
    showSug(`<div class="msg">${L2('Finding stations near you…', 'Mencari stesen berdekatan…')}</div>`);
    try {
      await Promise.all([loadStations(), getHere()]);
      sugMode = 'near'; showSug(nearList());
    } catch (e) {
      showSug(`<div class="msg">${e?.code === 1 ? L2('Location is off for this app. Allow it in your browser settings, or search by name.', 'Lokasi dimatikan untuk apl ini. Benarkan dalam tetapan pelayar, atau cari mengikut nama.')
        : L2("Couldn't get your location. Search by name instead.", 'Tidak dapat lokasi anda. Cari mengikut nama.')}</div>`);
    }
  };
  // At the pump: if you've allowed location before, fill in the station you're at (within 300 m).
  async function autoStation() {
    try {
      if (!navigator.permissions || (await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') return;
      const before = F('station').value;
      const [list, pos] = await Promise.all([loadStations(), getHere(300000)]);
      if (F('id').value || F('station').value !== before) return; // you've changed something meanwhile
      let best = null, bd = 0.3;
      list.forEach(st => { const d = distKm(pos, st); if (d < bd) { bd = d; best = st; } });
      if (!best) return;
      F('station').value = best.short; renderStations(); moreSummary();
      $('#stationHint').textContent = L2('📍 Filled in from your location', '📍 Diisi berdasarkan lokasi anda'); $('#stationHint').hidden = false;
    } catch {}
  }

  // Recent stations as one-tap pills under the station field
  function renderStations() {
    const seen = new Set(), list = [];
    [...entries].sort((a, b) => b.date.localeCompare(a.date)).forEach(x => {
      const n = (x.station || '').trim(), k = n.toLowerCase();
      if (n && !seen.has(k) && list.length < 4) { seen.add(k); list.push(n); }
    });
    const cur = F('station').value.trim().toLowerCase();
    $('#stationPills').innerHTML = list.map(n => `<button type="button" aria-pressed="${n.toLowerCase() === cur}">${esc(n)}</button>`).join('');
    $('#stationPills').hidden = !list.length;
  }
  $('#stationPills').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    F('station').value = b.textContent; F('station').dispatchEvent(new Event('input'));
  };
  F('station').addEventListener('input', renderStations);

  function resetForm() {
    $('#entryForm').reset();
    F('id').value = ''; F('date').value = today(); F('missed').checked = false;
    F('type').value = veh().lastType || 'RON95'; F('station').value = veh().lastStation || '';
    gauge.before = null; gauge.after = 100; buildMeters();
    lastEdited = []; pendingThumb = null;
    // Start with the right price for the fuel, so typing the total is enough.
    prefillPrice();
    updateBudiRow(); renderStations(); showSug(''); sugMode = null; $('#stationHint').hidden = true;
    $('#scanRes').hidden = true; $('#ocrRawWrap').hidden = true; $('#ocrStatus').textContent = ''; $('#scanLabel').textContent = 'Scan receipt';
    $('#delBtn').hidden = true; $('#saveBtn').textContent = 'Save'; $('#more').open = false;
    const est = odoNow(); F('odo').placeholder = est ? '≈ ' + Math.round(est) : L2('e.g. 45210', 'cth. 45210');
    placeRange(!!sorted().at(-1)?.rangeAfter || !!sorted().at(-1)?.rangeBefore);
    renderAmounts(); odoHint(); moreSummary();
  }
  // The dashboard range only takes up space for people who use it; otherwise it waits under Details.
  function placeRange(used) { const f = $('#rangeField'); if (used) $('#more').before(f); else $('#more .body').append(f); }

  function editEntry(id) {
    const x = entries.find(e => e.id === id); if (!x) return;
    resetForm();
    F('id').value = x.id; F('date').value = x.date; F('odo').value = x.odo; F('total').value = x.total;
    F('litres').value = x.litres; F('price').value = x.price; F('type').value = x.type;
    F('station').value = x.station || ''; F('missed').checked = !!x.missed;
    F('rangeBefore').value = x.rangeBefore ?? ''; F('rangeAfter').value = x.rangeAfter ?? '';
    F('budi').checked = isBudi(x); updateBudiRow();
    lastEdited = x.price ? ['price'] : []; // the pump price stays, so correcting the total or litres updates the other
    renderStations();
    setGauge('before', x.before ?? null); setGauge('after', x.after ?? (x.full ? 100 : null));
    $('#more').open = !!x.missed;
    $('#delBtn').hidden = false; $('#saveBtn').textContent = 'Save changes';
    if (x.hasReceipt) idb.get(x.id).then(src => {
      if (src && F('id').value === x.id) { $('#receiptThumb').src = src; $('#scanRes').hidden = false; $('#ocrStatus').textContent = 'Receipt saved. Scan again to replace it.'; }
    }).catch(() => {});
    placeRange(!!x.rangeBefore || !!x.rangeAfter); renderAmounts(); odoHint(); moreSummary();
    go('add');
  }
  $('#delBtn').onclick = () => { const id = F('id').value; back(); setTimeout(() => deleteEntry(id), 50); };
  $('#receiptThumb').onclick = () => showReceipt($('#receiptThumb').src, 'Receipt');

  $('#entryForm').onsubmit = async e => {
    e.preventDefault();
    let t = +F('total').value || 0, l = +F('litres').value || 0, p = +F('price').value || 0;
    if (!t && l && p) t = +(l * p).toFixed(2);
    if (!l && t && p) l = +(t / p).toFixed(3);
    if (!p && t && l) p = +(t / l).toFixed(3);
    if (!t || !l) { toast('Enter two of: total, litres, RM/litre'); F(t ? 'litres' : 'total').focus(); return; }
    const odo = +F('odo').value;
    if (!odo) { toast('Enter the odometer reading'); F('odo').focus(); return; }
    const id = F('id').value || crypto.randomUUID?.() || String(Date.now());
    const old = entries.find(x => x.id === id);
    const entry = {
      id, date: F('date').value || today(), odo, total: t, litres: l, price: p, type: F('type').value,
      before: gauge.before, after: gauge.after, full: gauge.after === 100, missed: F('missed').checked,
      station: F('station').value.trim(), hasReceipt: !!old?.hasReceipt, vehicleId: old?.vehicleId || settings.current,
      budi: !$('#budiRow').hidden && F('budi').checked,
      rangeBefore: +F('rangeBefore').value || null, rangeAfter: +F('rangeAfter').value || null
    };
    const prev = prevOf(entry.date, id);
    if (prev && odo <= prev.odo && !confirm(`Odometer ${odo} is not higher than the previous fill-up (${prev.odo}). Save anyway?`)) return;
    if (pendingThumb) {
      try { await idb.put(id, pendingThumb); entry.hasReceipt = true; }
      catch { toast('Receipt photo could not be stored'); }
    }
    entries = entries.filter(x => x.id !== id).concat(entry);
    save(KEY, entries); keepData();
    const v = settings.vehicles.find(v => v.id === entry.vehicleId);
    if (v) { v.lastType = entry.type; v.lastStation = entry.station; saveSettings(); }
    if (old) { back(); toast('Fill-up updated'); return; }
    if (entry.before != null) shownLevel = entry.before / 100; // the needle climbs from where it was to where it is now
    history.replaceState({ v: 'home', d: depth }, ''); view = 'add'; go('home', false);
    showSavedNote(entry); buzz([12, 60, 20]);
  };

  // After saving: how that tank did, and a small celebration when it's a record or a round number of fill-ups
  function showSavedNote(entry) {
    const r = FC.tankResult(legs(), entry.id), n = mine().length, round = FC.isMilestone(n), el = $('#savedNote');
    let html;
    if (r) {
      const usual = r.avg ? effText(r.avg) : '';
      const line = r.best ? L2('Your best tank yet!', 'Tangki terbaik anda setakat ini!')
        : r.pct == null ? L2('Your first consumption figure.', 'Angka penggunaan pertama anda.')
        : r.pct >= 3 ? L2(`${r.pct}% better than your usual ${usual}`, `${r.pct}% lebih baik daripada biasa (${usual})`)
        : r.pct <= -3 ? L2(`Below your usual ${usual}. Jams and short trips do that.`, `Di bawah biasa (${usual}). Jem dan perjalanan dekat memang begitu.`)
        : L2(`Right at your usual ${usual}`, `Sama seperti biasa (${usual})`);
      const [v, u] = effParts(r.kmpl);
      html = `<div class="big">${v} <small>${u}</small></div><div><b>${line}</b><br>${L2(`${num(r.km, 0)} km on that tank`, `${num(r.km, 0)} km dengan tangki itu`)}</div>`;
    } else html = '<div>' + (entry.missed ? 'Saved. Consumption restarts from this fill-up.'
      : n === 1 ? 'Saved your first fill-up. Consumption shows after the next one.'
      : entry.full || veh().tank ? 'Saved. Not enough readings for a consumption figure this time.'
      : 'Saved. Consumption shows after your next full-tank fill-up.') + '</div>';
    if (round) html += `<div class="mile">🎉 ${L2(`Fill-up number ${n}!`, `Isian ke-${n}!`)}</div>`;
    $('#savedText').innerHTML = html; el.classList.toggle('best', !!r?.best); el.hidden = false;
    if (r?.best || round) confetti();
  }
  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 44; i++) {
      const s = document.createElement('i');
      s.style.cssText = `left:${Math.random() * 100}%;background:${['#ffc629', '#ffffff', '#3fb8c6', '#ff6b57'][i % 4]};--x:${Math.random() * 120 - 60}px;--r:${Math.random() * 900 - 450}deg;animation-delay:${Math.random() * .35}s;animation-duration:${1.5 + Math.random()}s`;
      box.append(s);
    }
    document.body.append(box); setTimeout(() => box.remove(), 3200);
  }

  /* ---------- receipt OCR ---------- */
  $('.scanbtn').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#receipt').click(); } };
  $('#receipt').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    const img = await loadImage(file);
    pendingThumb = downscale(img, 1100, 0.7);
    $('#receiptThumb').src = pendingThumb; $('#scanRes').hidden = false; $('#ocrRawWrap').hidden = true; $('#scanLabel').textContent = 'Scan again';
    if (!window.Tesseract) { $('#ocrStatus').textContent = 'Receipt reader not loaded (offline?). Photo kept, type the values in.'; return; }
    const prog = $('#ocrProg'), bar = prog.firstElementChild;
    prog.hidden = false; bar.style.width = '0';
    $('#ocrStatus').textContent = 'Reading receipt…';
    try {
      const { data } = await Tesseract.recognize(downscale(img, 1600, 0.9, true), 'eng', {
        logger: m => { if (m.status === 'recognizing text') bar.style.width = Math.round(m.progress * 100) + '%'; }
      });
      $('#ocrRaw').textContent = data.text; $('#ocrRawWrap').hidden = false;
      applyParsed(parseReceipt(data.text));
    } catch (err) {
      console.error(err);
      $('#ocrStatus').textContent = 'Could not read this receipt. Type the values in.';
    } finally { prog.hidden = true; }
  };

  function applyParsed(r) {
    const found = [], type = r.type || F('type').value;
    // BUDI95: put in what you paid, not the full price printed before the subsidy
    const budi = settings.budi.on && type === 'RON95' && (r.budi || (F('id').value ? F('budi').checked : budiLeft((r.date || F('date').value || today()).slice(0, 7)) > 0));
    if (budi) r = FC.budiReceipt(r, budiPrice());
    if (r.total) { F('total').value = r.total.toFixed(2); found.push('total'); }
    if (r.litres) { F('litres').value = r.litres.toFixed(3); found.push('litres'); }
    if (r.price) { F('price').value = r.price.toFixed(3); found.push('price'); }
    const t = +F('total').value, l = +F('litres').value, p = +F('price').value;
    if (t && l && !p) F('price').value = (t / l).toFixed(3);
    if (t && p && !l) F('litres').value = (t / p).toFixed(3);
    if (l && p && !t) F('total').value = (l * p).toFixed(2);
    if (r.type) { F('type').value = r.type; found.push(r.type); }
    F('budi').checked = !!budi;
    lastEdited = +F('litres').value && +F('price').value ? ['price', 'litres'] : ['price']; // the litres are what was pumped: ticking BUDI95 changes the total
    updateBudiRow(); $$('#amtPills button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.amt === +F('total').value));
    if (!$('#budiRow').hidden && F('budi').checked) found.push('BUDI95');
    if (r.date) { F('date').value = r.date; found.push('date'); }
    moreSummary(); odoHint();
    $('#ocrStatus').textContent = found.length ? 'Found ' + found.join(', ') + '. Check them, then add the odometer.'
      : 'No amounts found. Type them in.';
    if (r.fromFull) $('#ocrStatus').textContent += ' ' + L2(`Changed to the BUDI95 price, RM ${num(budiPrice(), 2)}/L. Untick BUDI95 if you paid the full price.`, `Ditukar kepada harga BUDI95, RM ${num(budiPrice(), 2)}/L. Nyahtanda BUDI95 jika anda bayar harga penuh.`);
    if (found.length) F('odo').focus({ preventScroll: true });
  }

  const parseReceipt = raw => FC.parseReceipt(raw);

  function loadImage(file) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  function downscale(img, max, q, gray) {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    const g = c.getContext('2d'); if (gray) g.filter = 'grayscale(1) contrast(1.4)'; g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  }

  /* ---------- calculations (the maths is in js/core.js) ---------- */
  function legs() { return FC.computeLegs(sorted(), +veh().tank || 0); }
  const effText = kmpl => !kmpl ? '–' : settings.unit === 'l100' ? num(100 / kmpl, 1) + ' L/100km' : num(kmpl, 1) + ' km/L';
  const effParts = kmpl => !kmpl ? ['–', ''] : settings.unit === 'l100' ? [num(100 / kmpl, 1), 'L/100km'] : [num(kmpl, 1), 'km/L'];
  const avgOf = FC.avgOf;

  function inPeriod(date, p) {
    const d = new Date(date + 'T00:00'), now = new Date();
    if (p === 'month') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    if (p === '3m') { const c = new Date(now); c.setMonth(c.getMonth() - 3); return d >= c; }
    if (p === 'year') return d.getFullYear() === now.getFullYear();
    return true;
  }

  /* ---------- home ---------- */
  let shownLevel = 0, shownKm = 0; // what the gauge last showed, so it moves from there
  // The big dial: same marks as the vehicle's own gauge, red zone in the last step. Level is 0..1, or null when unknown.
  function dial(level, start) {
    const cx = 160, cy = 156, r = 128, n = steps(), red = 1 / n;
    const pt = (f, rr) => { const t = Math.PI * (1 - f); return (cx + rr * Math.cos(t)).toFixed(1) + ' ' + (cy - rr * Math.sin(t)).toFixed(1); };
    const arc = (f0, f1) => `M${pt(f0, r)} A${r} ${r} 0 0 1 ${pt(f1, r)}`;
    const ticks = Array.from({ length: n + 1 }, (_, i) => {
      const kind = tickKind(i, n), len = kind === 'l' ? 20 : kind === 'm' ? 15 : 9;
      return `<path d="M${pt(i / n, r - 13)} L${pt(i / n, r - 13 - len)}" class="tick${kind ? ' maj' : ''}"/>`;
    }).join('');
    const pos = l => `--deg:${((l - .5) * 180).toFixed(1)}deg;--off:${(1 - l).toFixed(3)}`;
    return `<svg class="dial" viewBox="0 0 320 176" role="img" aria-label="${level == null ? 'Fuel gauge' : `Estimated fuel left: about ${Math.round(level * 100)}%`}">
      <path d="${arc(0, 1)}" class="track"/>
      ${level == null ? '' : `<path d="${arc(0, 1)}" class="fill" pathLength="1" style="${pos(start)}"/>`}
      <path d="${arc(0, red)}" class="red"/>${ticks}
      <text x="58" y="172">0</text><text x="160" y="81">½</text><text x="262" y="172">1</text>
      ${level == null ? '' : `<g class="needle" style="${pos(start)}"><path d="M156 156 L159 56 h2 L164 156z"/></g>`}
      <circle cx="160" cy="156" r="11" class="hub"/></svg>`;
  }
  function sweep(box, level) { // let the browser paint the old position first, then move
    const els = box.querySelectorAll('.needle, .fill'); if (!els.length) return;
    box.getBoundingClientRect();
    els.forEach(e => { e.style.setProperty('--deg', ((level - .5) * 180).toFixed(1) + 'deg'); e.style.setProperty('--off', (1 - level).toFixed(3)); });
  }
  function countUp(el, from, to) {
    const t0 = performance.now(), run = t => { const p = Math.min(1, (t - t0) / 900), e = 1 - (1 - p) ** 3; el.textContent = num(from + (to - from) * e, 0); if (p < 1 && el.isConnected) requestAnimationFrame(run); };
    if (from === to || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    requestAnimationFrame(run);
    setTimeout(() => { el.textContent = num(to, 0); }, 1000); // always end on the right figure
  }
  const meterBar = (value, max, cls, label) => `<span class="bar ${cls}" role="progressbar" aria-valuenow="${Math.round(value)}" aria-valuemin="0" aria-valuemax="${max}" aria-label="${label}"><span style="width:${max ? Math.min(100, value / max * 100) : 0}%"></span></span>`;

  function renderHome() {
    const has = mine().length > 0;
    $('#emptyState').hidden = has; $('#homeContent').hidden = !has;
    $('#emptyTitle').textContent = settings.vehicles.length > 1 ? `No fill-ups for ${veh().name} yet` : 'No fill-ups yet';
    if (!has) { $('#emptyDial').innerHTML = dial(0, 0); shownLevel = shownKm = 0; return; }
    const s = sorted(), L = legs(), now = new Date(), last = s.at(-1), nf = nextFill(s, L);

    // gauge: how far you can still go
    const g = $('#rangeUpd'), level = nf?.level ?? null;
    g.classList.toggle('low', !!nf?.low);
    g.innerHTML = dial(level, level == null ? 0 : shownLevel) +
      (nf?.left != null ? `<span class="far"><b id="farKm">${num(nf.left, 0)}</b> km left</span>` : '<span class="far none">Tap to enter the km on your dashboard</span>') +
      `<span class="next">${nf?.low ? 'Fill up soon' : nf?.when ? 'Next fill ' + nf.when : ''}</span>` +
      `<span class="upd"><span>${nf?.checked ? `Checked dashboard ${daysAgo(nf.checked)}` : `Filled ${daysAgo(last.date)}`}</span><span class="pen">Update</span></span>`;
    if (level != null) { sweep(g, level); shownLevel = level; }
    if (nf?.left != null) { countUp($('#farKm'), shownKm, nf.left); shownKm = nf.left; }

    // money and consumption, each with the one comparison that matters
    const mk = today().slice(0, 7), pmk = localISO(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
    const sumOf = k => s.filter(x => x.date.startsWith(k)).reduce((t, x) => t + x.total, 0), spent = sumOf(mk), lastMonth = sumOf(pmk);
    const budget = +veh().budget || 0, day = now.getDate(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const pace = day >= 5 ? spent / day * dim : null, over = budget && spent > budget, warn = budget && !over && pace > budget * 1.05;
    $('#spentTile').innerHTML = `<span class="k">${'Spent in ' + now.toLocaleDateString(LOC, { month: 'short' })}</span><span class="v"><small>RM</small> ${num(spent, spent < 1000 ? 2 : 0)}</span>` +
      (budget ? meterBar(spent, budget, over ? 'over' : warn ? 'pace' : '', 'Monthly budget used') : '') +
      `<span class="s">${over ? `<b class="bad">RM ${num(spent - budget, 0)} over budget</b>` : warn ? `<b class="warnt">On pace for RM ${num(pace, 0)}</b>` : budget ? `RM ${num(budget - spent, 0)} left` : lastMonth ? `RM ${num(lastMonth, 0)} last month` : ''}</span>`;
    const avg = avgOf(L), [ev, eu] = effParts(avg);
    $('#effTile').innerHTML = `<span class="k">Your average</span><span class="v">${avg ? `${ev} <small>${eu}</small>` : '–'}</span><span class="s">${L.length ? 'Last tank ' + effText(L.at(-1).kmpl) : 'After 2 full tanks'}</span>`;

    // BUDI95 quota: per person, so counted across every vehicle. Warn before the pump when about one fill is left.
    const q = $('#budiTile'), quota = +settings.budi.quota || 0;
    q.hidden = !(settings.budi.on && quota && entries.some(isBudi));
    if (!q.hidden) {
      const used = budiUsed(mk), left = quota - used, pct = used / quota * 100;
      const fills = entries.filter(isBudi).slice(-5).map(x => x.litres).sort((x, y) => x - y), typical = fills[Math.floor(fills.length / 2)] || 30, n = Math.floor(left / typical);
      const note = left <= 0.5 ? `<b class="bad">Quota used up · RM ${num(+settings.budi.market, 2)}/L</b>`
        : left < typical * 1.5 ? `<b class="warnt">${num(left, 0)} L left · ${n >= 1 ? `about ${n} fill${n > 1 ? 's' : ''}` : 'not a full tank'}</b>`
        : `${num(left, 0)} L left this month`;
      q.innerHTML = `<span class="k">BUDI95</span><span class="s">${note}</span>` + meterBar(used, quota, pct >= 100 ? 'over' : pct >= 85 ? 'pace' : '', 'BUDI95 quota used this month');
    }
    renderAlerts(s, nf, L);
  }
  $('#budiTile').onclick = () => openSettings('budi');

  /* ---------- stats ---------- */
  $('#periodChips').onclick = e => { const b = e.target.closest('button'); if (!b) return; settings.period = b.dataset.p; saveSettings(); renderStats(); };
  function renderStats() {
    const s = sorted(), L = legs(), last = s.at(-1);
    $('#statsEmpty').hidden = !!last; $('#statsContent').hidden = !last; if (!last) return;
    const p = settings.period;
    $$('#periodChips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === p));
    const ps = s.filter(x => inPeriod(x.date, p)), pL = L.filter(x => inPeriod(x.date, p));
    const pSpent = ps.reduce((a, x) => a + x.total, 0), pLitres = ps.reduce((a, x) => a + x.litres, 0);
    const pAvg = avgOf(pL), avgPrice = pLitres ? pSpent / pLitres : null, rmKm = pAvg && avgPrice ? avgPrice / pAvg : null;
    const best = pL.length ? Math.max(...pL.map(x => x.kmpl)) : null, worst = pL.length ? Math.min(...pL.map(x => x.kmpl)) : null;
    const [bv] = effParts(best), [wv] = effParts(worst);
    const pc = myCosts().filter(c => inPeriod(c.date, p)), pOther = pc.reduce((a, c) => a + c.amount, 0), pKm = kmIn(s, p);
    $('#statTotal').innerHTML = `<div class="k">Fuel spent</div><div class="v">${rm(pSpent)}</div><div class="s">${ps.length} fill-up${ps.length === 1 ? '' : 's'} · ${num(pLitres, 0)} L</div>`;
    const mini = [
      ['Consumption', effText(pAvg), pL.length > 1 ? `best ${bv} · worst ${wv}` : ''],
      ['Fuel per km', rmKm ? 'RM ' + num(rmKm, 2) : '–', rmKm ? 'RM ' + num(rmKm * 100, 0) + ' / 100 km' : ''],
    ];
    if (pc.length) mini.push(
      ['Car costs', rm(pOther), topCats(pc)],
      ['All-in per km', pKm > 0 ? 'RM ' + num((pSpent + pOther) / pKm, 2) : '–', 'fuel + car costs']);
    $('#miniStats').innerHTML = ps.length ? mini.map(([k, v, sub]) => `<div><div class="k">${k}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`).join('')
      : '<div class="hint" style="grid-column:1/-1">No fill-ups in this period.</div>';

    // one chart at a time, picked with the tabs
    const c = settings.chart || 'spend', box = $('#chart'), W = Math.max(260, box.clientWidth || 300);
    $('#effTab').textContent = settings.unit === 'l100' ? 'L/100km' : 'km/L';
    $$('#chartTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.c === c));
    const dLabel = d => new Date(d + 'T00:00').toLocaleDateString(LOC, { day: 'numeric', month: 'short' });
    let note = '', html = '';
    if (c === 'spend') {
      const byMonth = {};
      ps.forEach(x => { const k = x.date.slice(0, 7); byMonth[k] = (byMonth[k] || 0) + x.total; });
      const months = Object.keys(byMonth).sort().slice(-Math.min(12, Math.floor(W / 42)));
      note = 'RM spent per month';
      html = months.length ? barChart(months.map(m => ({
        label: new Date(m + '-01T00:00').toLocaleDateString(LOC, { month: 'short' }), value: byMonth[m], tip: rm(byMonth[m])
      })), W) : '';
    } else if (c === 'price') {
      const ftype = last.type, pp = ps.filter(x => x.type === ftype && x.price > 0).slice(-24);
      if (pp.length >= 2) {
        const latest = pp.at(-1).price, ch = (latest / pp[0].price - 1) * 100;
        note = `${ftype} now <b>RM ${num(latest, 2)}</b> · ` + (Math.abs(ch) < 0.5 ? 'no change' :
          `<b class="${ch > 0 ? 'bad' : 'goodt'}">${ch > 0 ? '▲' : '▼'} ${num(Math.abs(ch), 1)}%</b> since ${dLabel(pp[0].date)}`);
        html = lineChart(pp.map(x => ({ label: dLabel(x.date), value: x.price })), W, 2, 'Price per litre');
      } else note = `${ftype} price per litre`;
    } else {
      const pts = pL.slice(-20);
      note = 'Per fill-up · dashed line is your average';
      html = pts.length ? lineChart(pts.map(x => ({ label: dLabel(x.date), value: settings.unit === 'l100' ? 100 / x.kmpl : x.kmpl })), W) : '';
    }
    $('#chartNote').innerHTML = note;
    box.innerHTML = html || '<div class="hint">Not enough fill-ups in this period yet.</div>';
    renderInsights(s);
  }
  $('#chartTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; settings.chart = b.dataset.c; saveSettings(); renderStats(); };
  let lastW = innerWidth;
  addEventListener('resize', () => { if (Math.abs(innerWidth - lastW) > 20 && view === 'stats') { lastW = innerWidth; renderStats(); } });

  /* ---------- insights (Stats): this week's price change, RON95 vs RON97 ---------- */
  function renderInsights(s) {
    const L = legs(), items = [], sen = v => Math.round(Math.abs(v) * 100);
    // 1. pump prices this week, for the fuels you actually use
    const pr = settings.prices;
    if (pr?.prev && daysSince(pr.date) <= 7) {
      const used = [...new Set(s.slice(-10).map(x => x.type))].filter(t => ['RON95', 'RON97', 'Diesel'].includes(t));
      const mine95 = settings.budi.on && (!used.length || used.includes('RON95')) ? [`${L2('you pay', 'anda bayar')} <b>RM ${num(budiPrice(), 2)}</b> ${L2('with BUDI95', 'dengan BUDI95')}`] : [];
      const parts = mine95.concat((used.length ? used : ['RON95']).map(t => {
        const k = { RON95: 'ron95', RON97: 'ron97', Diesel: 'diesel' }[t], ch = pr[k] - pr.prev[k];
        const label = t === 'RON95' && settings.budi.on ? L2('RON95 without BUDI', 'RON95 tanpa BUDI') : t;
        return `${label} RM ${num(pr[k], 2)} ${Math.abs(ch) < 0.005 ? L2('(no change)', '(tiada perubahan)')
          : `<span class="${ch < 0 ? 'dn' : 'up'}">${ch < 0 ? '▼' : '▲'} ${sen(ch)} sen</span>`}`;
      }));
      items.push(['⛽', `<b>${L2('This week at the pump', 'Harga pam minggu ini')}</b> (${shortDate(pr.date)}): ${parts.join(' · ')}`]);
    }
    // 2. RON95 vs RON97 for this car: the fuel in the tank for a stretch is the one put in at the start of it
    const idx = Object.fromEntries(s.map((x, i) => [x.id, i])), by = {};
    L.forEach(l => { const start = s[idx[l.id] - 1]; if (!start || !['RON95', 'RON97'].includes(start.type)) return;
      const g = by[start.type] ||= { km: 0, litres: 0, rm: 0, n: 0 }; g.km += l.km; g.litres += l.litres; g.rm += l.litres * start.price; g.n++; });
    if (by.RON95?.n >= 2 && by.RON97?.n >= 2) {
      const e95 = by.RON95.km / by.RON95.litres, e97 = by.RON97.km / by.RON97.litres, c95 = by.RON95.rm / by.RON95.km, c97 = by.RON97.rm / by.RON97.km;
      const d = Math.round((e97 / e95 - 1) * 100), dc = c97 - c95;
      items.push(['🧪', L2(`<b>RON97 vs RON95 in this car:</b> ${d >= 0 ? `${d}% more` : `${-d}% less`} km/L, and RM ${num(Math.abs(dc), 2)} ${dc >= 0 ? 'more' : 'less'} per km.${dc > 0.01 ? ' RON95 is the better buy.' : ''}`,
        `<b>RON97 berbanding RON95 untuk kereta ini:</b> km/L ${d >= 0 ? `${d}% lebih tinggi` : `${-d}% lebih rendah`}, dan RM ${num(Math.abs(dc), 2)} ${dc >= 0 ? 'lebih mahal' : 'lebih murah'} setiap km.${dc > 0.01 ? ' RON95 lebih berbaloi.' : ''}`)]);
    }
    const el = $('#insights'); el.hidden = !items.length;
    el.innerHTML = items.length ? items.map(([ic, t, cls]) => `<div class="it ${cls || ''}"><span class="ic">${ic}</span><div>${t}</div></div>`).join('') : '';
  }

  /* ---------- car costs ---------- */
  const CATS = { service: ['🔧', 'Service'], tyres: ['🛞', 'Tyres'], repair: ['🔩', 'Repair'], insurance: ['🛡️', 'Insurance'],
    roadtax: ['📄', 'Road tax'], toll: ['🛣️', 'Toll'], parking: ['🅿️', 'Parking'], tng: ['💳', 'TNG reload'], other: ['🧾', 'Other'] };
  const catName = c => (CATS[c] || CATS.other)[1], catIcon = c => (CATS[c] || CATS.other)[0];
  const myCosts = () => costs.filter(c => c.vehicleId === settings.current);
  const topCats = list => {
    const by = {}; list.forEach(c => by[c.cat] = (by[c.cat] || 0) + c.amount);
    return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => catName(c)).join(', ');
  };
  // km driven in a period: last odometer in it minus the last one before it
  const kmIn = (s, p) => {
    const inP = s.filter(x => inPeriod(x.date, p)); if (!inP.length) return 0;
    const prev = s.filter(x => x.date < inP[0].date).at(-1);
    return inP.at(-1).odo - (prev ?? inP[0]).odo;
  };
  const paceOf = FC.paceOf; // usual km per day over the last ~4 months of fill-ups
  // best guess of the odometer today: newest reading (fill-up, dashboard check or cost) plus usual km/day since
  function odoNow() {
    const s = sorted(), pts = s.map(x => [x.date, x.odo]), chk = veh().check;
    if (chk?.odo) pts.push([chk.date, chk.odo]);
    myCosts().forEach(c => c.odo && pts.push([c.date, c.odo]));
    if (!pts.length) return null;
    const best = pts.reduce((a, b) => b[1] > a[1] ? b : a);
    return best[1] + (paceOf(s) || 0) * Math.max(0, daysSince(best[0]));
  }
  const odoOn = date => daysSince(date) <= 3 ? odoNow() : sorted().filter(x => x.date <= date).at(-1)?.odo ?? null;

  const costDlg = $('#costDlg');
  let remTouched = false;
  $('#catPills').innerHTML = Object.entries(CATS).map(([k, [, n]]) => `<button type="button" role="radio" data-c="${k}">${n}</button>`).join('');
  function setCat(c) {
    $('#k-cat').value = c;
    $$('#catPills button').forEach(b => b.setAttribute('aria-checked', b.dataset.c === c));
    $('#catHint').hidden = c !== 'tng';
    if (!remTouched) $$('#k-rems input').forEach(i => i.checked = (veh().reminders || []).find(r => r.id === i.dataset.rem)?.cat === c);
  }
  $('#catPills').onclick = e => { const b = e.target.closest('button'); if (b) setCat(b.dataset.c); };
  function openCost(id, preset = {}) {
    const c = costs.find(x => x.id === id), rs = veh().reminders || [];
    remTouched = !!c || !!preset.remId;
    $('#costTitle').textContent = c ? 'Edit car cost' : 'Add car cost';
    $('#k-id').value = c?.id || '';
    $('#k-amount').value = c?.amount ?? ''; $('#k-date').value = c?.date || today();
    $('#k-odo').value = c?.odo ?? (preset.odo ? Math.round(preset.odo) : ''); $('#k-note').value = c?.note || '';
    const ticked = c ? (c.done || []) : preset.remId ? [preset.remId] : [];
    $('#k-rems').innerHTML = rs.length ? '<span class="lbl">Also mark as done</span>' + rs.map(r =>
      `<label class="check"><input type="checkbox" data-rem="${esc(r.id)}"${ticked.includes(r.id) ? ' checked' : ''}> ${esc(r.name)}</label>`).join('') : '';
    setCat(c?.cat || preset.cat || 'service');
    $('#k-del').hidden = !c;
    costDlg.showModal();
  }
  $('#k-rems').addEventListener('change', () => remTouched = true);
  costDlg.onclick = e => { if (e.target === costDlg) costDlg.close(); };
  $('#costForm').onsubmit = e => {
    e.preventDefault();
    const amount = +$('#k-amount').value;
    if (!(amount > 0)) { toast('Enter the amount'); $('#k-amount').focus(); return; }
    const id = $('#k-id').value || 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), old = costs.find(x => x.id === id);
    const done = $$('#k-rems input:checked').map(i => i.dataset.rem);
    const c = { id, vehicleId: old?.vehicleId || settings.current, date: $('#k-date').value || today(), cat: $('#k-cat').value, amount,
      odo: +$('#k-odo').value || null, note: $('#k-note').value.trim(), done };
    costs = costs.filter(x => x.id !== id).concat(c); save(CKEY, costs);
    const v = settings.vehicles.find(v => v.id === c.vehicleId);
    done.forEach(rid => {
      const r = v?.reminders?.find(r => r.id === rid);
      if (r && (!r.lastDate || c.date >= r.lastDate)) { r.lastDate = c.date; const o = c.odo || odoOn(c.date); if (o) r.lastKm = Math.round(o); }
    });
    saveSettings(); costDlg.close();
    toast(old ? 'Cost updated' : `${catName(c.cat)} ${rm(amount)} added`); refreshView();
  };
  $('#k-del').onclick = () => { const id = $('#k-id').value; costDlg.close(); deleteCost(id); };
  function deleteCost(id) {
    const c = costs.find(x => x.id === id); if (!c) return;
    costs = costs.filter(x => x.id !== id); save(CKEY, costs); openRow = null; refreshView();
    toast('Cost deleted', 'Undo', () => { costs.push(c); save(CKEY, costs); refreshView(); });
  }
  function refreshView() { if (view === 'home') renderHome(); if (view === 'stats') renderStats(); if (view === 'history') renderHistory(); if (view === 'settings') renderSettings(); }
  $('#addCostLink').onclick = () => openCost();
  $('#histTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; settings.histTab = b.dataset.h; saveSettings(); renderHistory(); };
  document.addEventListener('click', e => { if (e.target.closest('#histAddCost')) openCost(); });

  function renderCosts() {
    const list = myCosts().sort((a, b) => b.date.localeCompare(a.date) || (b.odo || 0) - (a.odo || 0));
    const add = '<button class="addcost" id="histAddCost">+ Add car cost</button>';
    $('#historyHint').hidden = !list.length; $('#historyHint').textContent = 'Tap to edit · swipe left to delete';
    if (!list.length) {
      $('#historyList').innerHTML = add + `<div class="card empty"><div class="big">🔧</div><h2>No car costs yet</h2>
        <p>Add service, tyres, road tax, insurance, tolls and parking to see what ${esc(veh().name)} really costs per km.</p></div>`;
      return;
    }
    const groups = [];
    list.forEach(c => { const k = c.date.slice(0, 7); (groups.at(-1)?.k === k ? groups.at(-1) : (groups.push({ k, items: [] }), groups.at(-1))).items.push(c); });
    $('#historyList').innerHTML = add + groups.map(g => {
      const name = new Date(g.k + '-01T00:00').toLocaleDateString(LOC, { month: 'long', year: 'numeric' });
      return `<div class="month"><div class="mh"><b>${name}</b><span>${rm(g.items.reduce((a, c) => a + c.amount, 0))}</span></div><div class="list">` +
        g.items.map(c => `<div class="swipe" data-id="${esc(c.id)}"><button class="del" tabindex="-1">Delete</button>
          <div class="front" role="button" tabindex="0" aria-label="Edit ${catName(c.cat)} on ${fmtDate(c.date)}">
            <div class="t">${catIcon(c.cat)} ${catName(c.cat)}</div><div class="amt">${rm(c.amount)}</div>
            <div class="m">${[fmtDay(c.date), c.odo ? num(c.odo, 0) + ' km' : '', esc(c.note || '')].filter(Boolean).join(' · ')}</div><div class="eff"></div>
          </div></div>`).join('') + '</div></div>';
    }).join('');
    $$('#historyList .swipe').forEach(r => bindSwipe(r, openCost, deleteCost));
  }

  /* ---------- service reminders ---------- */
  const PRESETS = [
    { name: 'Oil change', km: 10000, months: 6, cat: 'service' },
    { name: 'Road tax', months: 12, cat: 'roadtax' },
    { name: 'Insurance', months: 12, cat: 'insurance' },
    { name: 'Tyre rotation', km: 10000, cat: 'tyres' },
    { name: 'Battery', months: 24, cat: 'repair' },
    { name: 'Brake check', km: 20000, cat: 'service' },
  ];
  const shortDate = d => new Date(d + 'T00:00').toLocaleDateString(LOC, { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) });
  function remStatus(r) {
    const now = odoNow(), pace = paceOf(sorted());
    const { kmLeft, daysLeft, dueDate } = FC.remDue(r, now, today());
    const kmDays = kmLeft != null && pace ? kmLeft / pace : null;
    const overdue = (kmLeft != null && kmLeft < 0) || (daysLeft != null && daysLeft < 0);
    const soon = overdue || (kmLeft != null && kmLeft <= 1000) || (daysLeft != null && daysLeft <= 30);
    const parts = [];
    if (kmLeft != null) parts.push(kmLeft < 0 ? `${num(-kmLeft, 0)} km overdue` : `in ${num(kmLeft, 0)} km`);
    if (dueDate) parts.push(daysLeft < 0 ? `was due ${shortDate(dueDate)}` : daysLeft === 0 ? 'due today' : `by ${shortDate(dueDate)}`);
    return { overdue, soon, order: Math.min(daysLeft ?? Infinity, kmDays ?? Infinity), text: parts.join(' · ') || 'Add when it was last done' };
  }
  const dueAlerts = () => (veh().reminders || []).map(r => ({ r, st: remStatus(r) })).filter(x => x.st.soon).sort((a, b) => a.st.order - b.st.order)
    .map(({ r, st }) => ({ ic: catIcon(r.cat), html: `<b>${esc(r.name)}</b><div class="s${st.overdue ? ' bad' : ''}">${st.text}</div>`, acts: `<button data-done="${esc(r.id)}">Done</button>`, order: st.overdue ? 1 : 4 }));
  $('#alerts').addEventListener('click', e => {
    const b = e.target.closest('[data-done]'); if (!b) return;
    const r = veh().reminders.find(x => x.id === b.dataset.done); if (!r) return;
    const o = odoNow(); r.lastDate = today(); if (o) r.lastKm = Math.round(o); saveSettings(); renderHome();
    toast(`${r.name} marked done`, 'Add cost', () => openCost(null, { cat: r.cat || 'service', remId: r.id, odo: o }));
  });
  function renderRems() {
    const rs = veh().reminders || [];
    $('#remList').innerHTML = rs.length ? rs.map(r => {
      const st = remStatus(r), every = [+r.km ? num(+r.km, 0) + ' km' : '', +r.months ? r.months + ' month' + (+r.months === 1 ? '' : 's') : ''].filter(Boolean).join(' or ');
      return `<button class="remrow" data-rem="${esc(r.id)}"><span><b>${esc(r.name)}</b> <small>· every ${every}</small></span><small class="${st.overdue ? 'bad' : st.soon ? 'warnt' : ''}">Next ${st.text}</small></button>`;
    }).join('') : '<div class="hint" style="margin:6px 0 0">Get a heads-up before the oil change, road tax or insurance is due.</div>';
  }
  const remDlg = $('#remDlg');
  remDlg.onclick = e => { if (e.target === remDlg) remDlg.close(); };
  let remCat = null;
  function openRem(id) {
    const rs = veh().reminders || [], r = rs.find(x => x.id === id);
    $('#remTitle').textContent = r ? 'Edit reminder' : 'New reminder';
    $('#r-id').value = r?.id || ''; $('#r-name').value = r?.name || ''; $('#r-km').value = r?.km || ''; $('#r-months').value = r?.months || '';
    $('#r-lastDate').value = r?.lastDate || ''; $('#r-lastKm').value = r?.lastKm ?? ''; remCat = r?.cat ?? null;
    const o = odoNow(); $('#r-lastKm').placeholder = o ? 'now ≈ ' + Math.round(o) : '';
    const free = PRESETS.filter(p => !rs.some(x => x.name.toLowerCase() === p.name.toLowerCase()));
    $('#remPresets').innerHTML = r ? '' : free.map(p => `<button type="button" data-p="${p.name}">${p.name}</button>`).join('');
    $('#remPresets').hidden = !!r || !free.length;
    $('#r-del').hidden = !r; remDlg.showModal();
  }
  $('#remPresets').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = PRESETS.find(x => x.name === b.dataset.p);
    $('#r-name').value = p.name; $('#r-km').value = p.km || ''; $('#r-months').value = p.months || ''; remCat = p.cat;
    $$('#remPresets button').forEach(x => x.setAttribute('aria-pressed', x === b));
  };
  $('#addRem').onclick = () => openRem();
  $('#remList').onclick = e => { const b = e.target.closest('[data-rem]'); if (b) openRem(b.dataset.rem); };
  $('#remForm').onsubmit = e => {
    e.preventDefault();
    const name = $('#r-name').value.trim(), km = +$('#r-km').value || null, months = +$('#r-months').value || null;
    if (!name) { toast('Give the reminder a name'); $('#r-name').focus(); return; }
    if (!km && !months) { toast('Set every how many km or months'); $('#r-km').focus(); return; }
    const v = veh(); v.reminders = v.reminders || [];
    const id = $('#r-id').value || 'r' + Date.now().toString(36), old = v.reminders.find(x => x.id === id);
    let lastDate = $('#r-lastDate').value || null, lastKm = $('#r-lastKm').value === '' ? null : +$('#r-lastKm').value;
    if (!lastDate && lastKm == null) { lastDate = today(); const o = odoNow(); lastKm = o ? Math.round(o) : null; } // start counting now
    const r = { id, name, km, months, lastDate, lastKm, cat: remCat ?? old?.cat ?? null };
    v.reminders = old ? v.reminders.map(x => x.id === id ? r : x) : v.reminders.concat(r);
    saveSettings(); remDlg.close(); renderRems(); toast(old ? 'Reminder updated' : 'Reminder added');
  };
  $('#r-del').onclick = () => {
    const v = veh(), id = $('#r-id').value, r = v.reminders.find(x => x.id === id);
    v.reminders = v.reminders.filter(x => x.id !== id); saveSettings(); remDlg.close(); renderRems();
    toast('Reminder deleted', 'Undo', () => { v.reminders.push(r); saveSettings(); renderRems(); });
  };

  /* ---------- weekly pump prices from data.gov.my (official, public, no user data sent) ---------- */
  const PRICE_API = 'https://api.data.gov.my/data-catalogue/?id=fuelprice&filter=level@series_type&sort=-date&limit=2';
  async function updatePrices(force) {
    const pr = settings.prices;
    if (!force && pr?.checked && Date.now() - pr.checked < 6 * 36e5) return;
    if (!navigator.onLine) { if (force) toast("You're offline"); return; }
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
      const rows = await (await fetch(PRICE_API, { signal: ctl.signal })).json(), d = rows?.[0], p = rows?.[1]; clearTimeout(t);
      if (!d?.date || !(d.ron95 > 0)) throw new Error('bad data');
      const isNew = !pr || d.date > pr.date;
      settings.prices = { date: d.date, ron95: d.ron95, ron97: d.ron97, diesel: d.diesel, dieselEast: d.diesel_eastmsia, budi95: d.ron95_budi95, checked: Date.now(),
        prev: p?.ron95 > 0 ? { date: p.date, ron95: p.ron95, ron97: p.ron97, diesel: p.diesel } : pr?.prev ?? null };
      if (isNew) { settings.budi.market = d.ron95; if (d.ron95_budi95 > 0) settings.budi.price = d.ron95_budi95; }
      saveSettings();
      if (view === 'settings') renderSettings();
      if (view === 'home') renderHome();
      if (force) toast(isNew ? 'New prices for the week of ' + shortDate(d.date) : 'Prices are up to date');
    } catch { if (force) toast("Couldn't reach data.gov.my. Try again later."); }
  }
  function renderPrices() {
    const pr = settings.prices, f = v => v > 0 ? 'RM ' + num(v, 2) : '–';
    $('#priceGrid').innerHTML = [
      ['RON95 BUDI95', f(pr?.budi95 ?? settings.budi.price)], ['RON95', f(pr?.ron95 ?? settings.budi.market)],
      ['RON97', f(pr?.ron97)], ['Diesel', f(pr?.diesel) + (pr?.dieselEast && pr.dieselEast !== pr.diesel ? ` <small class="opt">(Sabah/Sarawak RM ${num(pr.dieselEast, 2)})</small>` : '')]
    ].map(([k, v]) => `<div><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
    $('#priceSrc').innerHTML = pr ? `Official weekly prices from data.gov.my for the week of <b>${shortDate(pr.date)}</b>. Checked ${daysAgo(localISO(new Date(pr.checked)))}.`
      : 'Prices update automatically from data.gov.my when you are online.';
  }
  $('#refreshPrices').onclick = () => updatePrices(true);
  addEventListener('online', () => updatePrices());

  /* ---------- shareable report (PNG) for the period picked on Home ---------- */
  async function shareFile(file, title) {
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title }); return 'shared'; }
      catch (e) { if (e.name === 'AbortError') return 'aborted'; }
    }
    download(file.name, file); return 'downloaded';
  }
  async function drawLogo(g, x, y, size) {
    try { const i = new Image(); i.src = 'icons/icon-512-v2.png'; await i.decode(); g.drawImage(i, x, y, size, size); } catch {} // the picture is fine without it
  }
  function reportData() {
    const p = settings.period, s = sorted(), ps = s.filter(x => inPeriod(x.date, p)), pc = myCosts().filter(c => inPeriod(c.date, p));
    const fuel = ps.reduce((a, x) => a + x.total, 0), litres = ps.reduce((a, x) => a + x.litres, 0), other = pc.reduce((a, c) => a + c.amount, 0);
    const km = kmIn(s, p), avg = avgOf(legs().filter(x => inPeriod(x.date, p)));
    const saved = settings.budi.on ? ps.filter(isBudi).reduce((a, x) => a + x.litres, 0) * Math.max(0, (+settings.budi.market || 0) - budiPrice()) : 0;
    const byCat = {}; pc.forEach(c => byCat[c.cat] = (byCat[c.cat] || 0) + c.amount);
    const months = {}; ps.forEach(x => { const k = x.date.slice(0, 7); months[k] = months[k] || [0, 0]; months[k][0] += x.total; });
    pc.forEach(c => { const k = c.date.slice(0, 7); months[k] = months[k] || [0, 0]; months[k][1] += c.amount; });
    const dates = ps.map(x => x.date).concat(pc.map(c => c.date)).sort(), now = new Date();
    const label = p === 'month' ? now.toLocaleDateString(LOC, { month: 'long', year: 'numeric' })
      : p === '3m' ? 'Last 3 months · to ' + fmtDate(today()) : p === 'year' ? String(now.getFullYear())
      : dates.length ? fmtDate(dates[0]) + ' – ' + fmtDate(dates.at(-1)) : 'All time';
    return { ps, pc, fuel, litres, other, km, avg, saved, byCat, months, label };
  }
  $('#shareReport').onclick = async () => {
    const d = reportData();
    if (!d.ps.length && !d.pc.length) { toast('Nothing logged in this period'); return; }
    const W = 1080, P = 72, rows = [];
    rows.push(['⛽ Fuel', rm(d.fuel), `${d.ps.length} fill-up${d.ps.length === 1 ? '' : 's'} · ${num(d.litres, 1)} L`]);
    Object.entries(d.byCat).sort((a, b) => b[1] - a[1]).forEach(([c, v]) => rows.push([catIcon(c) + ' ' + catName(c), rm(v), '']));
    const stats = [];
    if (d.km > 0) stats.push(['Distance', num(d.km, 0) + ' km']);
    if (d.avg) stats.push(['Consumption', effText(d.avg)]);
    if (d.km > 0) stats.push(['Cost per km', 'RM ' + num((d.fuel + d.other) / d.km, 2) + (d.other ? ' all-in' : '')]);
    if (d.saved >= 1) stats.push(['BUDI95 saved', '≈ ' + rm(d.saved)]);
    const mk = Object.keys(d.months).sort().slice(-12), showBars = mk.length >= 2;
    const H = 330 + rows.reduce((t, r) => t + (r[2] ? 126 : 92), 0) + 40 + (stats.length ? stats.length * 74 + 66 : 0) + (showBars ? 380 : 0) + 120;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    if (LANG === 'ms') { const ft = g.fillText.bind(g); g.fillText = (t, x, y) => ft(T(t), x, y); }
    const C = { bg: '#eef3f4', card: '#ffffff', text: '#111827', muted: '#6b7280', line: '#e5e7eb', accent: '#0a6573', other: '#f0a500' };
    const font = (w, sz) => g.font = `${w} ${sz}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    g.fillStyle = C.card; g.beginPath(); g.roundRect(32, 32, W - 64, H - 64, 36); g.fill();
    await drawLogo(g, W - P - 76, 80, 76);
    let y = P + 60;
    g.fillStyle = C.muted; font(600, 32); g.fillText('Fuel Log report · ' + d.label, P, y);
    y += 70; g.fillStyle = C.text; font(800, 60); g.fillText(veh().name, P, y);
    y += 110; font(800, 96); g.fillText(rm(d.fuel + d.other), P, y);
    y += 46; g.fillStyle = C.muted; font(500, 32); g.fillText('total spent', P, y);
    y += 40;
    rows.forEach(([k, v, sub]) => {
      g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(P, y); g.lineTo(W - P, y); g.stroke();
      y += 56; g.fillStyle = C.text; font(600, 38); g.fillText(k, P, y);
      g.textAlign = 'right'; font(700, 38); g.fillText(v, W - P, y); g.textAlign = 'left';
      if (sub) { g.fillStyle = C.muted; font(500, 28); g.fillText(sub, P + 58, y + 34); }
      y += sub ? 70 : 36;
    });
    if (stats.length) { y += 30; g.fillStyle = C.bg; g.beginPath(); g.roundRect(P - 16, y, W - 2 * P + 32, stats.length * 74 + 24, 24); g.fill(); y += 12; }
    stats.forEach(([k, v]) => { y += 52; g.fillStyle = C.muted; font(500, 34); g.fillText(k, P + 8, y); g.textAlign = 'right'; g.fillStyle = C.text; font(700, 36); g.fillText(v, W - P - 8, y); g.textAlign = 'left'; y += 22; });
    y += 12;
    if (showBars) {
      y += 70; g.fillStyle = C.muted; font(600, 30); g.fillText('Per month', P, y);
      g.fillStyle = C.accent; g.fillRect(W - P - 300, y - 22, 22, 22); g.fillStyle = C.muted; font(500, 26); g.fillText('Fuel', W - P - 268, y);
      g.fillStyle = C.other; g.fillRect(W - P - 170, y - 22, 22, 22); g.fillStyle = C.muted; g.fillText('Car costs', W - P - 138, y);
      const top = y + 30, base = top + 230, max = Math.max(...mk.map(k => d.months[k][0] + d.months[k][1])), bw = (W - 2 * P) / mk.length;
      mk.forEach((k, i) => {
        const [f, o] = d.months[k], x = P + i * bw + bw * 0.18, w = bw * 0.64, hf = f / max * 210, ho = o / max * 210;
        g.fillStyle = C.accent; g.fillRect(x, base - hf, w, hf); g.fillStyle = C.other; g.fillRect(x, base - hf - ho, w, ho);
        g.fillStyle = C.muted; font(500, 24); g.textAlign = 'center';
        g.fillText(new Date(k + '-01T00:00').toLocaleDateString(LOC, { month: 'short' }), x + w / 2, base + 36); g.textAlign = 'left';
      });
      y = base + 40;
    }
    g.fillStyle = C.muted; font(500, 24); g.fillText('Made with Fuel Log · ' + fmtDate(today()), P, H - P + 6);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const name = `fuel-log-${veh().name.replace(/[^\w-]+/g, '-')}-${today()}.png`.toLowerCase();
    const res = await shareFile(new File([blob], name, { type: 'image/png' }), 'Fuel Log report');
    if (res === 'downloaded') toast('Report saved as an image');
  };


  /* ---------- trip cost: how much a drive will cost and whether you'll need to stop for fuel ----------
     Towns come from the station list (the middle of each town's stations), so it works offline too. */
  let places = null;
  const loadPlaces = () => loadStations().then(() => places ||= (() => {
    const g = new Map();
    const add = (key, name, sub, st) => { const p = g.get(key) || { name, sub, lat: 0, lon: 0, n: 0 }; p.lat += st.lat; p.lon += st.lon; p.n++; g.set(key, p); };
    stations.forEach(st => {
      if (st.town) add('t|' + st.town.toLowerCase(), st.town, '', st);
      if (st.area) add('a|' + st.area.toLowerCase() + '|' + (st.town || '').toLowerCase(), st.area, st.town, st);
    });
    return [...g.values()].map(p => ({ ...p, lat: p.lat / p.n, lon: p.lon / p.n, hay: (p.name + ' ' + p.sub).toLowerCase(), town: !p.sub }));
  })());
  const trip = { from: null, to: null };
  const tripDlg = $('#tripDlg');
  const placeRow = (p, i) => '<button type="button" role="option" data-i="' + i + '"><b>' + esc(p.name) + '</b><small>' + esc(p.sub || L2('Town', 'Bandar')) + '</small></button>';
  let placeHits = [];
  async function searchPlaces(which) {
    const q = $('#t-' + which).value.trim().toLowerCase(), box = $('#t-' + which + 'Sug');
    trip[which] = null; tripCalc();
    if (q.length < 2) { box.innerHTML = ''; return; }
    try { await loadPlaces(); } catch { box.innerHTML = ''; return; }
    if ($('#t-' + which).value.trim().toLowerCase() !== q) return;
    const words = q.split(/\s+/);
    placeHits = places.filter(p => words.every(w => p.hay.includes(w)))
      .sort((a, b) => (b.name.toLowerCase().startsWith(words[0]) - a.name.toLowerCase().startsWith(words[0])) || (b.town - a.town) || b.n - a.n).slice(0, 6);
    box.innerHTML = placeHits.length ? placeHits.map(placeRow).join('') : '<div class="msg">' + L2('No town by that name. You can type the distance instead.', 'Tiada bandar dengan nama itu. Anda boleh taip jaraknya.') + '</div>';
    box.dataset.for = which;
  }
  let placeT = null;
  ['from', 'to'].forEach(which => {
    $('#t-' + which).addEventListener('input', () => { clearTimeout(placeT); placeT = setTimeout(() => searchPlaces(which), 120); });
    $('#t-' + which + 'Sug').addEventListener('click', e => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      const p = placeHits[+b.dataset.i]; if (!p) return;
      trip[which] = p; $('#t-' + which).value = p.sub ? p.name + ', ' + p.sub : p.name; $('#t-' + which + 'Sug').innerHTML = '';
      setTripKm();
      if (which === 'from' && !trip.to) $('#t-to').focus();
    });
  });
  $('#t-here').onclick = async () => {
    const b = $('#t-here'); b.disabled = true;
    try {
      const h = await getHere(), list = await loadPlaces().then(() => places.filter(p => p.town));
      const town = list.reduce((a, p) => distKm(h, p) < distKm(h, a) ? p : a);
      trip.from = { name: L2('Where I am', 'Lokasi saya'), sub: town.name, lat: h.lat, lon: h.lon };
      $('#t-from').value = L2('Where I am', 'Lokasi saya') + ' (' + town.name + ')'; $('#t-fromSug').innerHTML = '';
      setTripKm(); if (!trip.to) $('#t-to').focus();
    } catch { toast(L2("Couldn't get your location. Type a town instead.", 'Lokasi tidak dapat dikesan. Taip nama bandar.')); }
    b.disabled = false;
  };
  function setTripKm() {
    if (!trip.from || !trip.to) return;
    $('#t-km').value = Math.max(1, FC.roadKm(trip.from, trip.to)); $('#t-kmHint').hidden = false; tripCalc();
  }
  const l100 = () => settings.unit === 'l100';
  function openTrip() {
    const L = legs(), avg = avgOf(L.slice(-5)) || avgOf(L);
    $('#t-effLbl').textContent = l100() ? 'Your L/100 km' : 'Your km/L';
    $('#t-eff').value = avg ? (l100() ? (100 / avg).toFixed(1) : avg.toFixed(1)) : '';
    $('#t-eff').placeholder = l100() ? 'e.g. 7.5' : 'e.g. 13';
    tripDlg.showModal(); tripCalc();
    if (!$('#t-from').value && !$('#t-km').value) $('#t-from').focus();
  }
  $('#tripLink').onclick = openTrip;
  $('#t-km').addEventListener('input', () => { $('#t-kmHint').hidden = true; tripCalc(); });
  ['#t-eff', '#t-people', '#t-return'].forEach(id => $(id).addEventListener('input', tripCalc));
  $('#tripForm').onsubmit = e => e.preventDefault();
  function tripCalc() {
    const out = $('#tripRes'), km = +$('#t-km').value, effIn = +$('#t-eff').value;
    const kmpl = effIn > 0 ? (l100() ? 100 / effIn : effIn) : null;
    if (!(km > 0)) { out.innerHTML = ''; return; }
    if (!kmpl) { out.innerHTML = '<div class="s">' + L2("Enter your car's km/L. It fills in by itself after two full-tank fill-ups.", 'Masukkan km/L kereta anda. Ia diisi sendiri selepas dua kali isi penuh.') + '</div>'; return; }
    const v = veh(), type = v.lastType || 'RON95', market = +settings.budi.market || 3.87;
    const price = officialPrice(type) || lastPriceOf(type) || (type === 'RON95' ? market : null) || 3.87;
    const budi = type === 'RON95' && settings.budi.on, left = budi ? budiLeft(today().slice(0, 7)) : 0;
    const s = sorted(), nf = s.length ? nextFill(s, legs()) : null;
    const r = FC.tripCost({ km, roundTrip: $('#t-return').checked, kmpl, price: type === 'RON95' ? market : price,
      budiPrice: budi ? budiPrice() : 0, budiLeftL: left, tankL: +v.tank || 0, leftKm: nf?.left ?? null, people: Math.max(1, Math.round(+$('#t-people').value || 1)) });
    const lines = [];
    lines.push(['⛽', esc(type) + ' · ' + (r.budiL > 0
      ? (r.budiL >= r.litres - 0.05 ? L2('all at the BUDI95 price', 'semua pada harga BUDI95') + ' (' + rm(budiPrice()) + '/L)'
        : L2(num(r.budiL, 1) + ' L at ' + rm(budiPrice()) + ' (BUDI95 quota left), the rest at ' + rm(market), num(r.budiL, 1) + ' L pada ' + rm(budiPrice()) + ' (baki kuota BUDI95), selebihnya ' + rm(market)))
      : rm(type === 'RON95' ? market : price) + '/L')]);
    if (r.perPerson) lines.push(['👥', L2('<b>' + rm(r.perPerson) + '</b> each', '<b>' + rm(r.perPerson) + '</b> seorang')]);
    if (r.stops === 0) lines.push(['✅', L2('No fuel stop needed. About <b>' + num(r.leftAtEnd, 0) + ' km</b> left when you get there' + ($('#t-return').checked ? ' and back' : '') + '.',
      'Tak perlu berhenti isi minyak. Lebih kurang <b>' + num(r.leftAtEnd, 0) + ' km</b> lagi bila sampai' + ($('#t-return').checked ? ' dan balik' : '') + '.')]);
    else if (r.stops > 0) lines.push(['⚠️', '<span class="warn">' + (nf?.left != null
      ? L2('Refuel ' + (r.stops === 1 ? 'once' : r.stops + ' times') + ' on the way: the first time within about <b>' + num(r.firstStopKm, 0) + ' km</b>.',
        'Isi minyak ' + (r.stops === 1 ? 'sekali' : r.stops + ' kali') + ' dalam perjalanan: kali pertama dalam lebih kurang <b>' + num(r.firstStopKm, 0) + ' km</b>.')
      : L2('Needs about ' + r.stops + ' fill' + (r.stops === 1 ? '' : 's') + ' of a full tank on the way.', 'Perlu lebih kurang ' + r.stops + ' kali isi penuh dalam perjalanan.')) + '</span>']);
    else lines.push(['ℹ️', '<span class="s">' + L2('Set your tank size in Settings to see if you need to stop for fuel.', 'Tetapkan saiz tangki dalam Tetapan untuk tahu sama ada perlu berhenti isi minyak.') + '</span>']);
    out.innerHTML = '<div><div class="big">' + rm(r.rm) + '</div><div class="s">' + L2('≈ ' + num(r.litres, 1) + ' L for ' + num(r.dist, 0) + ' km at ' + effText(kmpl), '≈ ' + num(r.litres, 1) + ' L untuk ' + num(r.dist, 0) + ' km pada ' + effText(kmpl)) + '</div></div>'
      + lines.map(([ic, t]) => '<div class="ln"><span>' + ic + '</span><span>' + t + '</span></div>').join('');
  }

  /* ---------- year in review: a shareable picture of your year ---------- */
  const yirDlg = $('#yirDlg');
  let yirYear = null, yirBlob = null, yirUrl = null;
  const yirOf = year => FC.yearSummary({ s: sorted(), L: legs(), costs: myCosts(), year, isBudi, budiPrice: budiPrice(), market: +settings.budi.market || 0 });
  // Dec: this year so far; Jan: the year that just ended
  const yirSeason = () => { const d = new Date(), m = d.getMonth(); return m === 11 ? d.getFullYear() : m === 0 ? d.getFullYear() - 1 : null; };
  const yirKey = () => veh().id + ':' + yirSeason();
  function yirAlert() {
    const y = yirSeason(), sum = y && !(settings.yirSeen || []).includes(yirKey()) ? yirOf(y) : null;
    if (!(sum && sum.fills >= 5)) return null;
    return { ic: '🎉', order: 5, html: '<b>' + L2('Your ' + y + ' in Fuel Log', y + ' anda dalam Fuel Log') + '</b><div class="s">' + L2('See your year in one picture', 'Lihat tahun anda dalam satu gambar') + '</div>',
      acts: '<button class="later" data-yir="hide">' + L2('Hide', 'Sembunyi') + '</button><button data-yir="see">' + L2('See it', 'Lihat') + '</button>' };
  }
  function openYir(year) {
    const years = FC.yearsWithData(sorted());
    if (!years.length) { toast('Log a few fill-ups first'); return; }
    yirYear = years.includes(year) ? year : years[0];
    $('#yirYears').innerHTML = years.slice(0, 6).map(y => '<button data-y="' + y + '" aria-pressed="' + (y === yirYear) + '">' + y + '</button>').join('');
    yirDlg.showModal(); drawYir();
  }
  $('#yirOpen').onclick = () => openYir(yirSeason() ?? new Date().getFullYear());
  $('#yirYears').onclick = e => { const b = e.target.closest('[data-y]'); if (!b) return; yirYear = +b.dataset.y;
    $$('#yirYears button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawYir(); };
  yirDlg.addEventListener('close', () => { if (yirUrl) URL.revokeObjectURL(yirUrl); yirUrl = null; $('#yirImg').removeAttribute('src'); });
  async function drawYir() {
    const d = yirOf(yirYear); if (!d) return;
    const W = 1080, P = 80, MON = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString(LOC, { month: 'short' }));
    const tiles = [];
    tiles.push([L2('Fill-ups', 'Isian'), String(d.fills), num(d.litres, 0) + ' L']);
    if (d.km > 0) tiles.push([L2('Distance', 'Jarak'), num(d.km, 0) + ' km', d.costPerKm ? 'RM ' + num(d.costPerKm, 2) + L2(' per km', ' sekm') + (d.costsTotal ? L2(' all-in', ' termasuk semua') : '') : '']);
    if (d.avg) tiles.push([L2('Consumption', 'Penggunaan'), effText(d.avg), d.best ? L2('best ', 'terbaik ') + effText(d.best.kmpl) : '']);
    if (d.top) tiles.push([L2('Favourite station', 'Stesen kegemaran'), d.top.name, L2(d.top.n + ' visit' + (d.top.n === 1 ? '' : 's'), d.top.n + ' kali')]);
    if (d.saved >= 1) tiles.push([L2('BUDI95 saved', 'Jimat BUDI95'), '≈ ' + rm(d.saved), num(d.budiL, 0) + ' L']);
    if (d.costsTotal) tiles.push([L2('Car costs', 'Kos kereta'), rm(d.costsTotal), L2('service, tyres, tolls…', 'servis, tayar, tol…')]);
    if (d.minPrice != null && d.maxPrice > d.minPrice + 0.005) tiles.push([L2('Price paid', 'Harga dibayar'), 'RM ' + num(d.minPrice, 2) + '–' + num(d.maxPrice, 2), L2('per litre', 'seliter')]);
    if (d.vsLastYear != null) tiles.push([L2('vs ' + (d.year - 1), 'berbanding ' + (d.year - 1)), (d.vsLastYear > 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(d.vsLastYear * 100)) + '%', L2('on fuel', 'untuk minyak')]);
    const rows = Math.ceil(tiles.length / 2), TH = 170, H = 520 + rows * (TH + 24) + 330 + 110;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    if (LANG === 'ms') { const ft = g.fillText.bind(g); g.fillText = (t, x, y, m) => ft(T(t), x, y, m); }
    const font = (w, sz) => g.font = w + ' ' + sz + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const fit = (t, max) => { let s = String(t); while (s.length > 3 && g.measureText(s).width > max) s = s.slice(0, -2); return s === String(t) ? s : s.trimEnd() + '…'; };
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b2e38'); bg.addColorStop(1, '#0a5160');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.arc(W - 90, 120, 260, 0, Math.PI * 2); g.fill();
    await drawLogo(g, W - P - 92, 48, 92);
    let y = P + 40;
    g.fillStyle = '#ffd76a'; font(700, 34); g.fillText(L2('YEAR IN REVIEW · ', 'TAHUN ANDA · ') + d.year, P, y);
    y += 74; g.fillStyle = '#fff'; font(800, 64); g.fillText(fit(veh().name, W - 2 * P), P, y);
    y += 150; font(850, 132); g.fillText(rm(d.spent), P, y);
    y += 56; g.fillStyle = '#d3e6ea'; font(500, 36); g.fillText(L2('spent on fuel', 'dibelanjakan untuk minyak'), P, y);
    y += 60;
    const tw = (W - 2 * P - 24) / 2;
    tiles.forEach(([k, v, sub], i) => {
      const x = P + (i % 2) * (tw + 24), ty = y + Math.floor(i / 2) * (TH + 24);
      g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.roundRect(x, ty, tw, TH, 26); g.fill();
      g.fillStyle = '#ffd76a'; font(600, 28); g.fillText(fit(k, tw - 56), x + 28, ty + 50);
      g.fillStyle = '#fff'; font(750, 46); g.fillText(fit(v, tw - 56), x + 28, ty + 106);
      if (sub) { g.fillStyle = '#d3e6ea'; font(500, 26); g.fillText(fit(sub, tw - 56), x + 28, ty + 146); }
    });
    y += rows * (TH + 24) + 50;
    g.fillStyle = '#ffd76a'; font(600, 30); g.fillText(L2('Fuel per month', 'Minyak setiap bulan'), P, y);
    const max = Math.max(...d.months, 1), top = y + 30, base = top + 200, bw = (W - 2 * P) / 12;
    d.months.forEach((v, i) => {
      const h = Math.max(v > 0 ? 6 : 2, v / max * 190), x = P + i * bw + bw * 0.16, w = bw * 0.68;
      g.fillStyle = i === d.busiest && v > 0 ? '#ffc629' : 'rgba(255,255,255,.55)'; g.beginPath(); g.roundRect(x, base - h, w, h, 8); g.fill();
      g.fillStyle = '#d3e6ea'; font(500, 22); g.textAlign = 'center'; g.fillText(MON[i], x + w / 2, base + 34); g.textAlign = 'left';
    });
    if (d.months[d.busiest] > 0) { g.fillStyle = '#fde68a'; font(600, 28); g.textAlign = 'right';
      g.fillText(L2('Most: ', 'Paling banyak: ') + MON[d.busiest] + ' · ' + rm(d.months[d.busiest]), W - P, y); g.textAlign = 'left'; }
    g.fillStyle = 'rgba(255,255,255,.7)'; font(500, 26); g.fillText(L2('Made with Fuel Log', 'Dibuat dengan Fuel Log'), P, H - P + 10);
    yirBlob = await new Promise(r => cv.toBlob(r, 'image/png'));
    if (yirUrl) URL.revokeObjectURL(yirUrl);
    yirUrl = URL.createObjectURL(yirBlob); $('#yirImg').src = yirUrl;
  }
  $('#yirShare').onclick = async () => {
    if (!yirBlob) return;
    const name = ('fuel-log-' + yirYear + '-' + veh().name.replace(/[^\w-]+/g, '-') + '.png').toLowerCase();
    const res = await shareFile(new File([yirBlob], name, { type: 'image/png' }), L2('My ' + yirYear + ' in Fuel Log', yirYear + ' saya dalam Fuel Log'));
    if (res === 'downloaded') toast('Image saved');
  };

  // Home shows one thing that needs you at a time, the most urgent first; the rest open with "more".
  const daysSince = d => Math.round((new Date(today() + 'T00:00') - new Date(d + 'T00:00')) / 864e5);
  let showAll = false;
  function renderAlerts(s, nf, L) {
    const list = dueAlerts(), last = s.at(-1), since = daysSince(last.date);
    // a fill-up you may have forgotten to log
    const gaps = s.slice(-7).map((x, i, a) => i ? daysSince(a[i - 1].date) - daysSince(x.date) : null).filter(g => g > 0);
    const every = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 10;
    const emptyByNow = nf?.left === 0 && !nf.checked && since >= 2;
    if (veh().nudged !== last.id && (emptyByNow || since >= Math.max(7, Math.round(every * 1.6))))
      list.push({ ic: '⛽', order: 0, html: emptyByNow ? 'By our estimate your tank is about empty. Isi minyak and forgot to log it?' : `It's been <b>${since} days</b> since your last fill-up. Isi minyak and forgot to log it?`,
        acts: '<button class="later" data-nudge="fill">Not yet</button><button data-go="add">Log it</button>' });
    // no tank size: the gauge can't work
    if (nf?.left == null && !+veh().tank) list.push({ ic: '🛢️', order: 2, html: L2('Add your tank size to see how far you can go.', 'Tambah saiz tangki untuk lihat berapa jauh lagi anda boleh pergi.'), acts: '<button data-set="vehicle">' + L2('Add it', 'Tambah') + '</button>' });
    // the last 2 tanks against your usual
    if (L.length >= 5) {
      const recent = L.slice(-2), base = L.slice(-10, -2).map(x => x.kmpl).sort((a, b) => a - b);
      const usual = base[Math.floor(base.length / 2)], now = recent.reduce((a, x) => a + x.km, 0) / recent.reduce((a, x) => a + x.litres, 0);
      const pct = Math.round((now / usual - 1) * 100);
      if (pct <= -15) list.push({ ic: '🛞', order: 3, html: L2(`<b>Last 2 tanks ${-pct}% below usual</b><div class="s">Check the tyre pressure first. If it stays low, a service may be due.</div>`,
        `<b>2 tangki terakhir ${-pct}% di bawah biasa</b><div class="s">Periksa tekanan tayar dahulu. Jika masih rendah, mungkin perlu servis.</div>`), acts: '' });
      else if (pct >= 10) list.push({ ic: '👍', order: 7, html: L2(`Your last 2 tanks were <b>${pct}% better</b> than usual.`, `2 tangki terakhir <b>${pct}% lebih baik</b> daripada biasa.`), acts: '' });
    }
    // BUDI95 fill-ups that were scanned at the full price before the subsidy
    const full = FC.fullPriceBudi(entries, budiPrice()).filter(x => !(settings.fullOk || []).includes(x.id));
    if (settings.budi.on && full.length) list.push({ ic: '🧾', order: 2, html: L2(`<b>${full.length} BUDI95 fill-up${full.length === 1 ? '' : 's'} saved at the full price</b><div class="s">Change to RM ${num(budiPrice(), 2)}/L? Your litres stay the same.</div>`,
      `<b>${full.length} isian BUDI95 disimpan pada harga penuh</b><div class="s">Tukar kepada RM ${num(budiPrice(), 2)}/L? Jumlah liter kekal.</div>`),
      acts: '<button class="later" data-full="keep">' + L2('Keep', 'Kekalkan') + '</button><button data-full="fix">' + L2('Change', 'Tukar') + '</button>' });
    // a backup that's due
    const total = entries.length + costs.length, lb = settings.lastBackup, snooze = settings.backupSnooze;
    if (total >= 5 && (!lb || daysSince(lb) >= 30) && !(snooze && snooze > today()))
      list.push({ ic: '💾', order: 6, html: lb ? L2(`Your last backup was <b>${daysAgo(lb)}</b>.`, `Sandaran terakhir <b>${T(daysAgo(lb))}</b>.`) : L2('Your log is only on this phone. Keep a backup.', 'Rekod anda hanya ada di telefon ini. Simpan sandaran.'),
        acts: '<button class="later" data-nudge="backup">Later</button><button id="nudgeBackup">Back up</button>' });
    const yir = yirAlert(); if (yir) list.push(yir);
    list.sort((a, b) => a.order - b.order);
    const rest = list.length - 1;
    $('#alerts').innerHTML = (showAll ? list : list.slice(0, 1)).map(x => `<div class="alert"><span class="ic" aria-hidden="true">${x.ic}</span><div class="msg">${x.html}</div>${x.acts ? `<div class="acts">${x.acts}</div>` : ''}</div>`).join('') +
      (rest > 0 ? `<button class="link morealerts" data-more aria-expanded="${showAll}">${showAll ? L2('Show less', 'Tunjuk kurang') : L2(`${rest} more`, `${rest} lagi`)}</button>` : '');
  }
  $('#alerts').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('more' in b.dataset) { showAll = !showAll; renderHome(); }
    if (b.dataset.set) openSettings(b.dataset.set);
    if (b.dataset.full) {
      const list = FC.fullPriceBudi(entries, budiPrice()).filter(x => !(settings.fullOk || []).includes(x.id));
      if (b.dataset.full === 'keep') { settings.fullOk = [...(settings.fullOk || []), ...list.map(x => x.id)].slice(-200); saveSettings(); renderHome(); return; }
      const was = list.map(x => [x, x.price, x.total]);
      list.forEach(x => { x.price = budiPrice(); x.total = Math.round(x.litres * x.price * 100) / 100; });
      save(KEY, entries); renderHome();
      toast(L2('Changed to the BUDI95 price', 'Ditukar kepada harga BUDI95'), 'Undo', () => { was.forEach(([x, p, t]) => { x.price = p; x.total = t; }); save(KEY, entries); refreshView(); });
    }
    if (b.dataset.yir === 'see') openYir(yirSeason());
    if (b.dataset.yir === 'hide') { settings.yirSeen = [...(settings.yirSeen || []), yirKey()].slice(-20); saveSettings(); renderHome(); }
    if (b.dataset.nudge === 'fill') { veh().nudged = sorted().at(-1)?.id; saveSettings(); renderHome(); }
    if (b.dataset.nudge === 'backup') { const d = new Date(); d.setDate(d.getDate() + 7); settings.backupSnooze = localISO(d); saveSettings(); renderHome(); }
    if (b.id === 'nudgeBackup') backup().then(ok => ok && renderHome());
  });

  // Estimate fuel left and when the next fill-up is likely.
  // Best source first: a range you entered from the dashboard today, then the range shown after the last fill-up,
  // then gauge × tank size × your km/L. Distance since the fill-up comes from the odometer if you gave it, else your usual pace.
  function nextFill(s, L) {
    if (!s.length) return null;
    const last = s.at(-1), tank = +veh().tank || 0, avg = avgOf(L.slice(-5));
    const daysFrom = d => Math.max(0, Math.round((new Date(today() + 'T00:00') - new Date(d + 'T00:00')) / 864e5));
    const kmPerDay = paceOf(s);
    const chk = veh().check?.fillId === last.id ? veh().check : null;
    let kmSince = null;
    if (chk?.odo > last.odo) kmSince = chk.odo - last.odo + (kmPerDay || 0) * daysFrom(chk.date);
    else if (kmPerDay) kmSince = kmPerDay * daysFrom(last.date);

    let left = null;
    if (chk?.range != null) left = chk.range - (kmPerDay || 0) * daysFrom(chk.date);
    else if (last.rangeAfter && kmSince != null) left = last.rangeAfter - kmSince;
    else if (tank && avg && last.after != null && kmSince != null) left = last.after / 100 * tank * avg - kmSince;
    if (left != null) left = Math.max(0, left);

    // what a full tank is worth in km (for the dial), and how many km you usually have left when you refill
    const fullRange = last.rangeAfter ? last.rangeAfter / ((last.after || 100) / 100) : (tank && avg ? tank * avg : null);
    const level = left != null && fullRange ? Math.min(1, left / fullRange) : null;
    const median = a => a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : null;
    const rb = median(s.map(x => x.rangeBefore).filter(v => v > 0));
    const gb = median(s.map(x => x.before).filter(v => v != null));
    const reserve = rb ?? (fullRange ? (gb ?? 15) / 100 * fullRange : 50);

    const when = days => {
      if (days <= 0.5) return '<b>due now</b>';
      const d = new Date(); d.setDate(d.getDate() + Math.round(days));
      return '<b>' + d.toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' }) + '</b>';
    };
    if (left != null) return { left, level, checked: chk?.date, low: left < 60, when: kmPerDay ? when((left - reserve) / kmPerDay) : '' };

    // No fuel estimate: fall back to how often you usually fill up.
    const gaps = s.slice(-7).map((x, i, a) => i ? (new Date(x.date) - new Date(a[i - 1].date)) / 864e5 : null).filter(g => g > 0);
    if (!gaps.length) return null;
    const every = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    return { when: when(every - daysFrom(last.date)), every: Math.round(every) };
  }

  // "Update" on Home: type what the dashboard shows right now.
  const checkDlg = $('#checkDlg');
  document.addEventListener('click', e => {
    if (!e.target.closest('#rangeUpd')) return;
    $('#c-range').value = ''; $('#c-odo').value = ''; checkDlg.showModal(); $('#c-range').focus();
  });
  checkDlg.onclick = e => { if (e.target === checkDlg) checkDlg.close(); };
  $('#checkForm').onsubmit = e => {
    e.preventDefault();
    const range = +$('#c-range').value, odo = +$('#c-odo').value, last = sorted().at(-1);
    if (!range && !odo) { toast('Enter the range or the odometer'); return; }
    if (odo && last && odo < last.odo) { toast(`Odometer is lower than your last fill-up (${num(last.odo, 0)} km)`); return; }
    veh().check = { date: today(), range: range || null, odo: odo || null, fillId: last?.id };
    saveSettings(); checkDlg.close(); renderHome(); toast('Range updated');
  };

  // Charts are drawn at the real on-screen width so text stays a readable 11px on phones.
  function barChart(data, W) {
    const H = 170, P = { l: 4, r: 4, t: 20, b: 22 }, max = Math.max(...data.map(d => d.value)) || 1;
    const bw = Math.min(56, (W - P.l - P.r) / data.length), gap = Math.max(6, bw * 0.28);
    const x0 = P.l + ((W - P.l - P.r) - bw * data.length) / 2;
    const bars = data.map((d, i) => {
      const h = Math.max(2, (H - P.t - P.b) * d.value / max), x = x0 + i * bw + gap / 2, y = H - P.b - h, cx = x + (bw - gap) / 2;
      return `<rect x="${x}" y="${y}" width="${bw - gap}" height="${h}" rx="4" fill="var(--fill)"><title>${d.tip}</title></rect>
        <text x="${cx}" y="${y - 6}" text-anchor="middle">${Math.round(d.value)}</text>
        <text x="${cx}" y="${H - 6}" text-anchor="middle">${d.label}</text>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Spent per month"><line x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}" stroke="var(--line)"/>${bars}</svg>`;
  }
  function lineChart(data, W, dec = 0, label = 'Consumption per fill-up') {
    const H = 170, P = { l: dec ? 36 : 26, r: 10, t: 12, b: 22 };
    const vals = data.map(d => d.value), mn = Math.min(...vals), mx = Math.max(...vals);
    const span = (mx - mn) || mx * 0.05 || 1, lo = Math.max(0, mn - span * 0.3), hi = mx + span * 0.3;
    const X = i => data.length === 1 ? (W + P.l - P.r) / 2 : P.l + 8 + i * (W - P.l - P.r - 16) / (data.length - 1);
    const Y = v => H - P.b - (v - lo) / (hi - lo || 1) * (H - P.t - P.b);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const path = data.map((d, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(d.value).toFixed(1)).join(' ');
    const step = Math.ceil(data.length / Math.max(2, Math.floor((W - P.l) / 64)));
    const grid = [lo, (lo + hi) / 2, hi].map(v => `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${P.l - 5}" y="${Y(v) + 4}" text-anchor="end">${num(v, dec)}</text>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">${grid}
      <line x1="${P.l}" x2="${W - P.r}" y1="${Y(avg)}" y2="${Y(avg)}" stroke="var(--accent)" stroke-dasharray="4 4" opacity=".5"/>
      <path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
      ${data.map((d, i) => `<circle cx="${X(i)}" cy="${Y(d.value)}" r="${data.length > 14 ? 3 : 4}" fill="var(--card)" stroke="var(--accent)" stroke-width="2"><title>${d.label}: ${num(d.value, dec ? 3 : 1)}</title></circle>`).join('')}
      ${data.map((d, i) => i % step ? '' : `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${d.label}</text>`).join('')}
    </svg>`;
  }

  /* ---------- history ---------- */
  function renderHistory() {
    const tab = settings.histTab === 'costs' ? 'costs' : 'fuel';
    $$('#histTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.h === tab));
    if (tab === 'costs') return renderCosts();
    $('#historyHint').textContent = 'Tap a fill-up to edit · swipe left to delete';
    const usual = {}; let common = '', avg = avgOf(legs());
    sorted().forEach(x => { usual[x.type] = (usual[x.type] || 0) + 1; if (!common || usual[x.type] > usual[common]) common = x.type; });
    const L = Object.fromEntries(legs().map(x => [x.id, x])), s = sorted().reverse();
    $('#historyHint').hidden = !s.length;
    if (!s.length) {
      $('#historyList').innerHTML = `<div class="card empty"><div class="big">🧾</div><h2>Nothing logged yet</h2><p>Your fill-ups will appear here, grouped by month.</p>
        <button class="primary" data-go="add" style="padding:12px 22px">Log a fill-up</button></div>`;
      return;
    }
    const groups = [];
    s.forEach(x => { const k = x.date.slice(0, 7); (groups.at(-1)?.k === k ? groups.at(-1) : (groups.push({ k, items: [] }), groups.at(-1))).items.push(x); });
    $('#historyList').innerHTML = groups.map(g => {
      const tot = g.items.reduce((a, x) => a + x.total, 0), lit = g.items.reduce((a, x) => a + x.litres, 0);
      const name = new Date(g.k + '-01T00:00').toLocaleDateString(LOC, { month: 'long', year: 'numeric' });
      return `<div class="month"><div class="mh"><b>${name}</b><span>${rm(tot)} · ${num(lit, 0)} L</span></div><div class="list">` +
        g.items.map(x => {
          const leg = L[x.id], tags = [];
          if (x.type !== common) tags.push(`<span class="pill">${esc(x.type)}</span>`); // only what's unusual
          if (!x.full) tags.push('<span class="pill w">partial</span>');
          if (x.missed) tags.push('<span class="pill w">after missed</span>');
          const meta = [num(x.litres, 1) + ' L', num(x.odo, 0) + ' km', x.station ? esc(x.station) : ''].filter(Boolean).join(' · ');
          const d = leg && avg ? leg.kmpl / avg - 1 : 0, how = d >= .05 ? 'up' : d <= -.05 ? 'dn' : '';
          return `<div class="swipe" data-id="${esc(x.id)}"><button class="del" tabindex="-1">Delete</button>
            <div class="front" role="button" tabindex="0" aria-label="Edit fill-up on ${fmtDate(x.date)}">
              <div class="t">${fmtDay(x.date)}${x.hasReceipt ? '<button class="rcpt" aria-label="View receipt" title="View receipt">🧾</button>' : ''}${tags.join('')}</div>
              <div class="amt">${rm(x.total)}</div>
              <div class="m">${meta}</div>
              <div class="eff ${how}">${leg ? effText(leg.kmpl) : ''}</div>
            </div></div>`;
        }).join('') + '</div></div>';
    }).join('');
    // Wrap the call: forEach would pass the index and list as the edit and delete handlers.
    $$('#historyList .swipe').forEach(r => bindSwipe(r));
  }

  let openRow = null;
  const closeRow = r => { if (!r) return; r.querySelector('.front').style.transform = ''; r._open = false; if (openRow === r) openRow = null; };
  function bindSwipe(row, edit = editEntry, del = deleteEntry) {
    const front = row.querySelector('.front'), id = row.dataset.id, OPEN = -88;
    let x0, y0, dx = 0, down = false, moved = false;
    front.addEventListener('pointerdown', e => {
      if (e.button > 0 || e.target.closest('.rcpt')) return;
      if (openRow && openRow !== row) closeRow(openRow);
      x0 = e.clientX; y0 = e.clientY; dx = row._open ? OPEN : 0; down = true; moved = false;
    });
    front.addEventListener('pointermove', e => {
      if (!down) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!moved) {
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { down = false; return; } // vertical scroll
        if (Math.abs(mx) < 8) return;
        moved = true; front.setPointerCapture(e.pointerId); front.style.transition = 'none';
      }
      dx = Math.min(0, mx + (row._open ? OPEN : 0));
      front.style.transform = `translateX(${dx}px)`;
    });
    const end = () => {
      if (!down) return; down = false; front.style.transition = '';
      if (!moved) { if (row._open) closeRow(row); else edit(id); return; }
      if (dx < -row.offsetWidth * 0.55) { front.style.transform = `translateX(-100%)`; setTimeout(() => del(id), 160); }
      else if (dx < OPEN / 2) { front.style.transform = `translateX(${OPEN}px)`; row._open = true; openRow = row; }
      else closeRow(row);
    };
    front.addEventListener('pointerup', end);
    front.addEventListener('pointercancel', () => { down = false; front.style.transition = ''; closeRow(row); });
    front.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit(id); }
      if (e.key === 'Delete' || e.key === 'Backspace') del(id);
    });
    row.querySelector('.del').onclick = () => del(id);
    row.querySelector('.rcpt')?.addEventListener('click', async e => {
      e.stopPropagation();
      const x = entries.find(v => v.id === id); let src = null; try { src = await idb.get(id); } catch {}
      showReceipt(src, fmtDate(x.date) + ' · ' + rm(x.total));
    });
  }

  function deleteEntry(id) {
    const x = entries.find(e => e.id === id); if (!x) return;
    entries = entries.filter(e => e.id !== id); save(KEY, entries);
    openRow = null; renderHistory(); renderHome();
    // Photo stays in storage until the next start-up tidy, so Undo restores it too.
    toast('Fill-up deleted', 'Undo', () => { entries.push(x); save(KEY, entries); renderHistory(); renderHome(); });
  }

  /* ---------- day / night ---------- */
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');
  const isNight = () => settings.theme === 'dark' || (settings.theme !== 'light' && darkMQ.matches);
  function applyTheme() {
    const t = settings.theme || 'auto';
    if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    const night = isNight();
    $('meta[name="theme-color"]').setAttribute('content', night ? '#07191f' : '#eef3f4');
    $$('#themeTabs button').forEach(b => b.setAttribute('aria-checked', b.dataset.t === t));
  }
  $('#themeTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; settings.theme = b.dataset.t; saveSettings(); applyTheme(); };
  darkMQ.addEventListener?.('change', applyTheme);

  /* ---------- settings & data ---------- */
  // One line under each section, so most things can be read without opening anything
  function setSums() {
    const v = veh(), pr = settings.prices, rs = (v.reminders || []).map(r => ({ r, st: remStatus(r) })).sort((a, b) => a.st.order - b.st.order);
    $('#sum-vehicle').textContent = v.name + ' · ' + (+v.tank ? L2(`${v.tank} L tank`, `tangki ${v.tank} L`) : L2('tank size not set', 'saiz tangki belum ditetapkan'));
    $('#sum-reminders').textContent = rs.length ? `${T(rs[0].r.name)} ${T(rs[0].st.text)}` : L2('None yet', 'Belum ada');
    $('#sum-budi').textContent = settings.budi.on ? L2(`${num(+settings.budi.quota, 0)} L a month at RM ${num(budiPrice(), 2)}`, `${num(+settings.budi.quota, 0)} L sebulan pada RM ${num(budiPrice(), 2)}`) : L2('Off', 'Tidak digunakan');
    $('#sum-prices').textContent = (settings.budi.on ? `BUDI95 RM ${num(budiPrice(), 2)} · ` : '') + `RON95 RM ${num(pr?.ron95 ?? +settings.budi.market, 2)}` + (pr?.ron97 ? ` · RON97 RM ${num(pr.ron97, 2)}` : '');
    const th = settings.theme || 'auto';
    $('#sum-display').textContent = [th === 'light' ? L2('Day', 'Siang') : th === 'dark' ? L2('Night', 'Malam') : 'Auto', LANG === 'ms' ? 'Bahasa Melayu' : 'English', settings.unit === 'l100' ? 'L/100 km' : 'km/L'].join(' · ');
    $('#sum-data').textContent = settings.lastBackup ? L2(`Backed up ${daysAgo(settings.lastBackup)}`, `Disandarkan ${T(daysAgo(settings.lastBackup))}`) : L2('Not backed up yet', 'Belum disandarkan');
  }
  $('#view-settings').addEventListener('input', () => setTimeout(setSums)); $('#view-settings').addEventListener('click', () => setTimeout(setSums));
  function renderSettings() {
    const v = veh(); setSums();
    $('#s-veh').innerHTML = settings.vehicles.map(x => `<option value="${esc(x.id)}"${x.id === v.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
    $('#s-vehRow').hidden = settings.vehicles.length < 2;
    $('#s-name').value = v.name; $('#s-tank').value = v.tank; $('#s-budget').value = v.budget; $('#s-steps').value = String(steps());
    $('#delVeh').hidden = settings.vehicles.length < 2;
    $$('#unitTabs button').forEach(b => b.setAttribute('aria-checked', b.dataset.u === settings.unit));
    $$('#langTabs button').forEach(b => b.setAttribute('aria-checked', b.dataset.l === LANG));
    renderRems(); renderPrices(); renderStorage();
    $('#s-budiOn').checked = settings.budi.on; $('#budiFields').hidden = !settings.budi.on;
    $('#s-budiQuota').value = settings.budi.quota; $('#s-budiPrice').value = settings.budi.price; $('#s-marketPrice').value = settings.budi.market;
  }
  $('#s-veh').onchange = () => switchVehicle($('#s-veh').value);
  $('#s-name').oninput = () => { veh().name = $('#s-name').value.trim() || 'Vehicle'; saveSettings(); $('#s-veh').selectedOptions[0].textContent = veh().name; };
  $('#s-tank').oninput = () => { veh().tank = $('#s-tank').value; saveSettings(); };
  $('#s-budget').oninput = () => { veh().budget = $('#s-budget').value; saveSettings(); };
  $('#s-budiOn').onchange = () => { settings.budi.on = $('#s-budiOn').checked; $('#budiFields').hidden = !settings.budi.on; saveSettings(); };
  [['s-budiQuota', 'quota'], ['s-budiPrice', 'price'], ['s-marketPrice', 'market']].forEach(([id, k]) =>
    $('#' + id).oninput = () => { settings.budi[k] = +$('#' + id).value || 0; saveSettings(); });
  $('#s-steps').onchange = () => { veh().gaugeSteps = +$('#s-steps').value; saveSettings(); buildMeters(); };
  $('#unitTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; settings.unit = b.dataset.u; saveSettings(); $$('#unitTabs button').forEach(x => x.setAttribute('aria-checked', x === b)); };
  $('#langTabs').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.l === LANG) return; settings.lang = b.dataset.l; saveSettings(); location.reload(); };
  $('#addVeh').onclick = () => {
    const v = newVehicle('Vehicle ' + (settings.vehicles.length + 1));
    settings.vehicles.push(v); switchVehicle(v.id);
    $('#s-name').focus(); $('#s-name').select(); toast('Vehicle added. Give it a name.');
  };
  $('#delVeh').onclick = () => {
    const v = veh(), n = mine().length;
    if (!confirm(`Delete "${v.name}"${n ? ` and its ${n} fill-up${n === 1 ? '' : 's'}` : ''}? This cannot be undone.`)) return;
    entries = entries.filter(x => x.vehicleId !== v.id); save(KEY, entries);
    costs = costs.filter(c => c.vehicleId !== v.id); save(CKEY, costs);
    settings.vehicles = settings.vehicles.filter(x => x.id !== v.id);
    switchVehicle(settings.vehicles[0].id); tidyPhotos(); toast('Vehicle deleted');
  };

  const download = (name, data, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.download = name; a.click(); };
  // Ask the browser to keep our data even when the phone is low on space (installed apps usually get this).
  async function keepData() {
    try { if (navigator.storage?.persist && !(await navigator.storage.persisted()) && (entries.length || costs.length)) await navigator.storage.persist(); } catch {}
  }
  async function renderStorage() {
    let ok = false; try { ok = await navigator.storage?.persisted?.(); } catch {}
    $('#persistNote').textContent = ok ? L2('✓ This phone keeps your data permanently.', '✓ Telefon ini menyimpan data anda secara kekal.')
      : L2('Your browser may clear this data if the phone runs low on space or the app is unused for weeks. Install the app and back up now and then.',
           'Pelayar mungkin memadam data ini jika storan telefon hampir penuh atau apl tidak digunakan berminggu-minggu. Pasang apl dan buat sandaran sekali-sekala.');
    $('#s-backupPhotos').checked = !!settings.backupPhotos;
    const ids = entries.filter(x => x.hasReceipt).map(x => x.id);
    const mb = b => b < 1e5 ? (LANG === "ms" ? "kurang 0.1 MB" : "under 0.1 MB") : num(b / 1048576, 1) + " MB";
    let bytes = 0; for (const id of ids) { try { bytes += ((await idb.get(id)) || '').length * 0.75; } catch {} }
    $('#photoSize').textContent = ids.length ? L2(`${ids.length} photo${ids.length === 1 ? '' : 's'}, ${mb(bytes)}`, `${ids.length} gambar, ${mb(bytes)}`)
      : L2('No receipt photos yet', 'Belum ada gambar resit');
  }
  $('#s-backupPhotos').onchange = () => { settings.backupPhotos = $('#s-backupPhotos').checked; saveSettings(); };
  async function backup() {
    const data = { settings, entries, costs };
    if (settings.backupPhotos) {
      data.photos = {};
      for (const x of entries.filter(x => x.hasReceipt)) { try { const p = await idb.get(x.id); if (p) data.photos[x.id] = p; } catch {} }
    }
    const name = `fuel-log-${today()}.json`, text = JSON.stringify(data, null, 1);
    // On phones, the share sheet lets you save straight to Google Drive, Files, email or WhatsApp.
    if (await shareFile(new File([text], name, { type: 'application/json' }), 'Fuel Log backup') === 'aborted') return false;
    settings.lastBackup = today(); delete settings.backupSnooze; saveSettings();
    toast('Backup saved'); return true;
  }
  $('#expJson').onclick = () => backup().then(ok => ok && view === 'home' && renderHome());
  const csvText = FC.csvText; // quotes text, and stops spreadsheets running it as a formula
  $('#expCsv').onclick = () => {
    const vname = id => settings.vehicles.find(v => v.id === id)?.name || '';
    const all = [...entries].sort((a, b) => vname(a.vehicleId).localeCompare(vname(b.vehicleId)) || a.date.localeCompare(b.date) || a.odo - b.odo);
    const legsAll = {}; const cur = settings.current;
    settings.vehicles.forEach(v => { settings.current = v.id; legs().forEach(l => legsAll[l.id] = l); }); settings.current = cur;
    const rows = [['vehicle', 'date', 'odometer_km', 'fuel', 'litres', 'price_per_l_rm', 'total_rm', 'gauge_before_pct', 'gauge_after_pct', 'full_tank', 'missed_previous', 'budi95', 'range_before_km', 'range_after_km', 'km_since_last', 'km_per_l', 'station']]
      .concat(all.map(x => [csvText(vname(x.vehicleId)), x.date, x.odo, csvText(x.type), x.litres, x.price, x.total, x.before ?? '', x.after ?? '', x.full, !!x.missed, isBudi(x), x.rangeBefore ?? '', x.rangeAfter ?? '',
        legsAll[x.id]?.km ?? '', legsAll[x.id] ? legsAll[x.id].kmpl.toFixed(2) : '', csvText(x.station)]));
    download(`fuel-log-${today()}.csv`, rows.map(r => r.join(',')).join('\n'), 'text/csv');
    if (costs.length) setTimeout(() => {
      const cr = [['vehicle', 'date', 'category', 'amount_rm', 'odometer_km', 'note']].concat([...costs].sort((a, b) => a.date.localeCompare(b.date))
        .map(c => [csvText(vname(c.vehicleId)), c.date, csvText(catName(c.cat)), c.amount, c.odo ?? '', csvText(c.note)]));
      download(`car-costs-${today()}.csv`, cr.map(r => r.join(',')).join('\n'), 'text/csv');
    }, 600);
  };
  // A backup file can come from anyone, so every record is rebuilt by js/core.js (clean*) before it's used.
  const CAT_KEYS = Object.keys(CATS);
  $('#impJson').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text()); const list = Array.isArray(d) ? d : d.entries;
      if (!Array.isArray(list)) throw 0;
      const ids = new Set(entries.map(x => x.id)); const add = list.map(FC.cleanEntry).filter(x => x && !ids.has(x.id));
      // receipt photos come along when the backup included them
      let photos = 0;
      for (const x of add) {
        const p = d.photos && Object.hasOwn(d.photos, x.id) ? d.photos[x.id] : null;
        if (FC.okPhoto(p)) { try { await idb.put(x.id, p); x.hasReceipt = true; photos++; continue; } catch {} }
        x.hasReceipt = false;
      }
      if (Array.isArray(d.settings?.vehicles)) { // bring in vehicles we don't have yet
        const have = new Set(settings.vehicles.map(v => v.id));
        d.settings.vehicles.map(v => FC.cleanVehicle(v, CAT_KEYS)).filter(v => v && !have.has(v.id)).forEach(v => settings.vehicles.push(v));
        saveSettings();
      }
      entries = entries.concat(add); save(KEY, entries); adoptOrphans(); await tidyPhotos();
      if (Array.isArray(d.costs)) {
        const have = new Set(costs.map(c => c.id)), vs = new Set(settings.vehicles.map(v => v.id));
        costs = costs.concat(d.costs.map(c => FC.cleanCost(c, CAT_KEYS)).filter(c => c && !have.has(c.id)).map(c => vs.has(c.vehicleId) ? c : { ...c, vehicleId: settings.current }));
        save(CKEY, costs);
      }
      renderSettings(); renderTitle();
      toast(L2(`Imported ${add.length} fill-up(s)${photos ? ` and ${photos} receipt photo(s)` : ''}`, `${add.length} isian diimport${photos ? ` bersama ${photos} gambar resit` : ''}`));
    } catch { toast('That file is not a Fuel Log backup'); }
  };
  $('#wipe').onclick = () => { if (confirm('Delete ALL fill-ups, car costs and receipt photos? This cannot be undone.')) { entries = []; save(KEY, entries); costs = []; save(CKEY, costs); idb.clear().catch(() => {}); toast('All data deleted'); } };
  function loadDemo() {
    const base = new Date(); base.setMonth(base.getMonth() - 5); let odo = 42000;
    for (let i = 0; i < 14; i++) {
      const d = new Date(base); d.setDate(d.getDate() + i * 11);
      if (d > new Date()) break;
      const before = [15, 20, 25, 10, 30][i % 5], litres = +((100 - before) / 100 * 40).toFixed(2), price = budiPrice();
      entries.push({ id: 'demo' + i + Date.now(), date: localISO(d), odo, total: +(litres * price).toFixed(2), litres, price,
        type: 'RON95', before, after: 100, full: true, missed: false, station: 'Sample', hasReceipt: false, vehicleId: settings.current,
        budi: true, rangeBefore: Math.round(before / 100 * 480), rangeAfter: 480 + (i % 3) * 10 });
      odo += Math.round(380 + Math.sin(i) * 60);
    }
    if (!veh().tank) { veh().tank = '40'; saveSettings(); }
    const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); }, lastOdo = odo;
    [['service', 285, 120, 'Minor service, 5W-30'], ['roadtax', 90, 140, ''], ['insurance', 1180, 140, 'Renewal'], ['tyres', 640, 60, '2 front tyres'],
     ['toll', 45.6, 30, ''], ['parking', 32, 12, ''], ['toll', 38.2, 5, '']].forEach(([cat, amount, n, note], i) =>
      costs.push({ id: 'cdemo' + i + Date.now(), vehicleId: settings.current, date: ago(n), cat, amount, odo: cat === 'service' || cat === 'tyres' ? Math.round(lastOdo - n * 35) : null, note, done: [] }));
    if (!veh().reminders?.length) {
      veh().reminders = [
        { id: 'rdemo1', name: 'Oil change', km: 5000, months: 6, lastDate: ago(120), lastKm: Math.round(lastOdo - 4600), cat: 'service' },
        { id: 'rdemo2', name: 'Road tax', months: 12, lastDate: ago(140), lastKm: null, cat: 'roadtax' }];
      saveSettings();
    }
    save(CKEY, costs); save(KEY, entries); toast('Sample data added');
  }
  $('#loadDemo').onclick = () => { if (entries.length && !confirm('Add sample fill-ups to your existing data?')) return; loadDemo(); go('home'); };
  $('#demoBtn').onclick = () => { loadDemo(); renderHome(); };

  applyTheme();
  resetForm();
  renderTitle();
  renderHome();
  const action = new URLSearchParams(location.search).get('do');
  if (action) {
    history.replaceState({ v: 'home', d: 0 }, '', location.pathname);
    if (action === 'add') { go('add'); autoStation(); }
    if (action === 'range' && mine().length) $('#rangeUpd')?.click();
  }
  tidyPhotos();
  updatePrices();
  keepData();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('offline mode unavailable', e));
  // Close buttons in dialogs and the dismiss button on the "Saved" note (no inline onclick, so the page's security policy can block inline scripts)
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-close],[data-dismiss]'); if (!b) return;
    if (b.hasAttribute('data-close')) b.closest('dialog')?.close(); else b.parentElement.hidden = true;
  });
})();
