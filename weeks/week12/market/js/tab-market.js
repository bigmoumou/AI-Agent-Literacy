/* tab-market.js — 「市集」分頁：數位孿生的畫面。
   只透過 DESIGN §11（MarketSim）和 §12（MarketApp、MARKET_DATA）取資料；地圖、攤位、時段全部從 MarketSim.WORLD 讀。
   播放用 requestAnimationFrame（上限 30 fps，兩個 tick 之間插值）；暫停、分頁沒顯示、跑完時不排任何 rAF。 */
(function () {
  'use strict';
  var App = window.MarketApp;
  if (!App || !App.registerTab) return;

  var SPEEDS = [1, 4, 16];
  var DEFAULT_SPEED = 4;
  var FRAME_MS = 1000 / 30;
  var PANEL_MS = 200;
  var TIMELINE_EVENTS = ['power_trip', 'stall_suspended', 'stockout'];
  var LIST_EVENTS = ['power_trip', 'power_restore', 'fire_block', 'stall_suspended', 'stall_resumed', 'stockout',
    'restock', 'emergency_restock', 'queue_closed', 'item_stopped'];

  function t(key, vars) { return App.t('market.' + key, vars); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function money(v) {
    var neg = v < 0, s = String(Math.abs(Math.round(v)));
    s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '−' : '') + t('money', { v: s });
  }
  function num(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function tenth(v10) { return (v10 / 10).toFixed(1); }
  function minsec(sec) { sec = Math.round(sec); return t('unit.minsec', { m: Math.floor(sec / 60), s: sec % 60 }); }
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------- 狀態 ---------- */
  var root = null, refs = {}, renderer = null;
  var Sim = null, WORLD = null, TICKS = 0, TPM = 10, SLOT_T = 300, NSLOTS = 12;
  var visible = false, mounted = false;
  var applied = {};                 // 已套用的 decision / day / seed，用來判斷要不要重來
  var cur = null;                   // { decision, mode, day, seed }
  var sim = null, simT = 0, playing = false, speed = DEFAULT_SPEED, rafId = 0, lastTs = 0, lastPanelTs = 0;
  var bufA = makeSnap(), bufB = makeSnap(), prevS = bufA, nowS = bufB, prevValid = false, nowValid = false, snapVer = 0;
  var finalResult = null, preResult = null, runToken = 0;
  var selected = null, lastSummarySlot = -1;
  var itemNames = {}, typeNames = {};
  var seekPending = null, seekTimer = 0;
  var dayRuns = null, dayRunsKey = null, dayRunning = false;
  var decEditor = null;

  /* ---------- 資料 ---------- */
  function days() {
    var list = ((window.MARKET_DATA && window.MARKET_DATA.days) || []).slice();
    var cd = App.state && App.state.customDay;
    if (cd) list.push(cd);
    return list;
  }
  function customId() { var cd = App.state.customDay; return cd ? (cd.id || 'custom') : null; }
  function dayById(id) {
    var list = days();
    for (var i = 0; i < list.length; i++) if ((list[i].id || (list[i] === App.state.customDay ? 'custom' : '')) === id) return list[i];
    return list[0] || null;
  }
  function effectiveDecision() {
    var st = App.state || {}, base = window.MARKET_DATA && window.MARKET_DATA.baseline;
    if (st.decision && (!st.precheck || st.precheck.ok)) return { decision: st.decision, mode: 'own' };
    if (st.decision || (st.precheck && st.precheck.ok === false) || (st.decisionText && String(st.decisionText).trim())) return { decision: base, mode: 'fallback' };
    return { decision: base, mode: 'baseline' };
  }
  function currentSeed() {
    var s = App.state && App.state.seed;
    return (typeof s === 'number' && isFinite(s)) ? s : Sim.OFFICIAL_SEEDS[0];
  }
  function slotIndexAt(tick) { return Math.max(0, Math.min(NSLOTS - 1, Math.floor(Math.min(tick, TICKS - 1) / SLOT_T))); }
  function hhmm(tick) { return Sim.tickToTime(Math.max(0, Math.min(TICKS, tick))).slice(0, 5); }
  function stallDef(slot) {
    var d = cur && cur.decision;
    if (!d || !d.stalls) return null;
    for (var i = 0; i < d.stalls.length; i++) if (d.stalls[i].slot === slot) return d.stalls[i];
    return null;
  }

  /* ---------- 快照（view 的副本；view 的陣列會被引擎重複使用） ---------- */
  function makeSnap() {
    return { ver: 0, tick: 0, time: '', visitors: { n: 0, id: new Int32Array(256), x: new Int32Array(256), y: new Int32Array(256), state: new Uint8Array(256), type: new Uint8Array(256) },
      stalls: [], segments: [], fire_lanes: [], circuits: [], totals: {} };
  }
  function copyView(v, s) {
    var n = v.visitors.n, sv = s.visitors;
    if (sv.id.length < n) {
      var c = Math.max(n, sv.id.length * 2);
      sv.id = new Int32Array(c); sv.x = new Int32Array(c); sv.y = new Int32Array(c); sv.state = new Uint8Array(c); sv.type = new Uint8Array(c);
    }
    sv.n = n;
    sv.id.set(v.visitors.id.subarray(0, n)); sv.x.set(v.visitors.x.subarray(0, n)); sv.y.set(v.visitors.y.subarray(0, n));
    sv.state.set(v.visitors.state.subarray(0, n)); sv.type.set(v.visitors.type.subarray(0, n));
    s.tick = v.tick; s.time = v.time;
    s.stalls = v.stalls.map(function (st) {
      var o = {}; for (var k in st) if (Object.prototype.hasOwnProperty.call(st, k)) o[k] = st[k];
      var stock = {}; if (st.stock) for (var it in st.stock) if (Object.prototype.hasOwnProperty.call(st.stock, it)) stock[it] = st.stock[it];
      o.stock = stock; return o;
    });
    s.segments = v.segments.map(function (g) { return { id: g.id, density_pct: g.density_pct }; });
    s.fire_lanes = (v.fire_lanes || []).map(function (f) { return { id: f.id, blocked: !!f.blocked }; });
    s.circuits = (v.circuits || []).map(function (c) { return { id: c.id, load_kw10: c.load_kw10, cap_kw10: c.cap_kw10, tripped: !!c.tripped }; });
    var tt = v.totals || {}; s.totals = { revenue: tt.revenue || 0, sold: tt.sold || 0, arrived: tt.arrived || 0, left: tt.left || 0, avg_wait_s: tt.avg_wait_s || 0, avg_satisfaction10: tt.avg_satisfaction10 || 0 };
    s.ver = ++snapVer;
  }

  /* ---------- 模擬推進 ---------- */
  function newSim() {
    sim = Sim.create(cur.decision, cur.day, cur.seed);
    nowValid = false; prevValid = false;
  }
  function advanceTo(k) {
    k = Math.max(0, Math.min(TICKS, k));
    if (!sim || k < sim.tick) newSim();
    if (k > sim.tick) {
      if (k - 1 > sim.tick) sim.step(k - 1 - sim.tick);
      copyView(sim.view(), prevS);
      sim.step(1);
      copyView(sim.view(), nowS);
      prevValid = true; nowValid = true;
    } else if (!nowValid) {
      copyView(sim.view(), nowS); nowValid = true; prevValid = false;
    }
  }
  function displayAlpha() {
    if (reduceMotion || !prevValid) return 1;
    var k = Math.ceil(simT);
    return 1 - (k - simT);
  }
  function drawNow() {
    if (!renderer || !nowValid) return;
    renderer.draw(prevValid ? prevS : null, nowS, displayAlpha());
  }

  /* ---------- 播放 ---------- */
  function frame(ts) {
    rafId = 0;
    if (!playing || !visible) return;
    rafId = requestAnimationFrame(frame);
    if (lastTs && ts - lastTs < FRAME_MS - 3) return;
    var dt = lastTs ? Math.min(ts - lastTs, 250) : FRAME_MS;
    lastTs = ts;
    simT = Math.min(TICKS, simT + dt / 1000 * speed * TPM);
    try { advanceTo(Math.ceil(simT)); } catch (e) { fail(e); return; }
    drawNow();
    if (ts - lastPanelTs > PANEL_MS || simT >= TICKS) { lastPanelTs = ts; updatePanel(); }
    if (simT >= TICKS) finish();
  }
  function startLoop() {
    if (rafId || !playing || !visible) return;
    lastTs = 0;
    rafId = requestAnimationFrame(frame);
  }
  function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
  function setPlaying(on) {
    if (on && simT >= TICKS) { seekTo(0); }
    playing = !!on;
    if (playing) startLoop(); else stopLoop();
    updateToggle();
  }
  function togglePlay() { setPlaying(!playing); }
  function finish() {
    playing = false; stopLoop(); simT = TICKS;
    try { if (!sim.done) sim.step(TICKS - sim.tick); finalResult = sim.result(); } catch (e) { fail(e); return; }
    updateToggle(); updatePanel(); renderResult();
  }
  function seekTo(tick, fromRange) {
    tick = Math.max(0, Math.min(TICKS, Math.round(tick)));
    simT = tick;
    try { advanceTo(tick); } catch (e) { fail(e); return; }
    drawNow(); updatePanel(!fromRange);
    if (tick >= TICKS && !finalResult) finish();
    updateToggle();
  }
  function requestSeek(tick) { seekPending = tick; if (!seekTimer) flushSeek(); }
  function flushSeek() {
    if (seekPending == null) { seekTimer = 0; return; }
    var tk = seekPending; seekPending = null;
    seekTo(tk, true);
    seekTimer = setTimeout(flushSeek, 90);
  }
  function nudge(minutes) { if (playing) setPlaying(false); seekTo(Math.round(simT / TPM + minutes) * TPM); }

  /* ---------- 重設（決策檔、日子、種子改變時） ---------- */
  function syncFromState(force) {
    if (!mounted) return;
    var st = App.state || {};
    var key = { decision: st.decision, precheck: st.precheck, dayId: st.dayId, seed: st.seed, customDay: st.customDay };
    var changed = force || Object.keys(key).some(function (k) { return applied[k] !== key[k]; });
    buildDayOptions(); buildSeedOptions(); updateDecisionStatus();
    if (!changed) return;
    applied = key;
    reset();
  }
  function reset() {
    stopLoop(); playing = false;
    var eff = effectiveDecision();
    var day = dayById(App.state.dayId);
    cur = { decision: eff.decision, mode: eff.mode, day: day, seed: currentSeed() };
    finalResult = null; preResult = null; lastSummarySlot = -1; simT = 0;
    refs.result.hidden = true; refs.error.hidden = true;
    var token = ++runToken;
    if (!cur.decision || !day) { fail(new Error('no decision/day')); return; }
    try { newSim(); advanceTo(0); } catch (e) { fail(e); return; }
    var info = WORLD.slots.map(function (sl) {
      var d = stallDef(sl.id);
      return { slot: sl.id, name: d ? (typeNames[d.type] || d.type) : '', lane: d ? d.queue : null, items: d ? d.menu.map(function (m) { return m.item; }) : [] };
    });
    renderer.setStalls(info);
    if (selected && !stallDef(selected)) selected = null;
    renderer.setSelected(selected);
    updateDayInfo(); buildStallList(); renderMarkers(); drawNow(); updatePanel(true); updateToggle(); markDayRunsStale();
    // 事件刻度：先完整跑一次（summary），在下一個空檔做，不擋住畫面
    setTimeout(function () {
      if (token !== runToken) return;
      try { preResult = Sim.run(cur.decision, cur.day, cur.seed, { log: 'summary' }); } catch (e) { preResult = null; }
      if (token === runToken) renderMarkers();
    }, 80);
    if (visible && !reduceMotion) setPlaying(true);
  }
  function fail(e) {
    stopLoop(); playing = false;
    refs.error.hidden = false;
    refs.error.textContent = t('error', { msg: (e && e.message) || String(e) });
    if (window.console) console.error(e);
    updateToggle();
  }

  /* ---------- 介面 ---------- */
  function build(container) {
    root = el('div', 'mk');
    root.innerHTML =
      '<div class="mk-bar">' +
        '<label class="mk-field"><span class="mk-k" data-s="day"></span><select class="mk-select mk-day"></select></label>' +
        '<div class="mk-field mk-seedf"><label class="mk-k" for="mk-seed" data-s="seed"></label>' +
          '<span class="mk-seedrow"><select class="mk-select mk-seed" id="mk-seed"></select>' +
          '<input class="mk-input mk-seed-input" type="number" inputmode="numeric" step="1" hidden>' +
          '<button type="button" class="mk-btn mk-seed-apply" hidden data-s="seedApply"></button></span></div>' +
        // 決策檔（2026-11-26 老師：貼上後看不出有沒有存、跑的是哪一份）：這一格永遠寫著市集「正在跑」哪一份；
        // 按右邊的按鈕展開下面的編輯區（.mk-dec-panel），在裡面按「套用並重跑」才會換，換完自己收起來、這一格亮一下。
        '<div class="mk-dec"><div class="mk-dec-now"><span class="mk-k" data-s="decision"></span><strong class="mk-dec-v"></strong><span class="mk-dec-sub"></span></div>' +
          '<button type="button" class="mk-btn mk-dec-open" aria-expanded="false" aria-controls="mk-dec-panel"></button></div>' +
      '</div>' +
      '<section class="mk-dec-panel" id="mk-dec-panel" hidden><div class="mk-dec-input"></div></section>' +
      '<p class="mk-dayinfo mk-dayinfo-top"></p>' +
      '<p class="mk-error" role="alert" hidden></p>' +
      '<div class="mk-main">' +
        '<div class="mk-stage">' +
          '<div class="mk-canvas-wrap"><canvas class="mk-canvas" tabindex="0" role="img"></canvas></div>' +
          '<div class="mk-play">' +
            '<button type="button" class="mk-btn mk-toggle"></button>' +
            '<div class="mk-speed" role="group"></div>' +
            '<span class="mk-speedhint" data-s="speedHint"></span>' +
            '<span class="mk-clock" aria-hidden="true"></span>' +
          '</div>' +
          '<div class="mk-tl">' +
            '<div class="mk-tl-hours" aria-hidden="true"></div>' +
            '<div class="mk-tl-track"><div class="mk-tl-ticks" aria-hidden="true"></div><div class="mk-tl-fill" aria-hidden="true"></div>' +
              '<input type="range" class="mk-range" min="0" step="1"></div>' +
            '<div class="mk-tl-marks" aria-hidden="true"></div>' +
          '</div>' +
        '</div>' +
        '<aside class="mk-side">' +
          '<p class="mk-dayinfo mk-dayinfo-side"></p>' +
          '<dl class="mk-stats">' +
            '<div class="mk-stat mk-stat-time"><dt data-s="now"></dt><dd class="mk-v-time"></dd></div>' +
            '<div class="mk-stat"><dt data-s="revenue"></dt><dd class="mk-v-rev"></dd></div>' +
            '<div class="mk-stat"><dt data-s="avgWait"></dt><dd class="mk-v-wait"></dd></div>' +
            '<div class="mk-stat"><dt data-s="avgSat"></dt><dd class="mk-v-sat"></dd></div>' +
            '<div class="mk-stat"><dt data-s="inMarket"></dt><dd class="mk-v-in"></dd></div>' +
          '</dl>' +
          '<section class="mk-result" hidden>' +
            '<h3 class="mk-h"><span data-s="result"></span> <span class="mk-note" data-s="resultNote"></span></h3>' +
            '<dl class="mk-scores"></dl>' +
            '<p class="mk-profit"></p>' +
            '<h4 class="mk-h4"><span data-s="events"></span> <span class="mk-note" data-s="eventsHint"></span></h4>' +
            '<ol class="mk-events"></ol>' +
          '</section>' +
          '<section class="mk-stalls">' +
            '<h3 class="mk-h"><span data-s="stalls"></span> <span class="mk-note" data-s="stallsHint"></span></h3>' +
            '<ul class="mk-stall-list"></ul>' +
            '<div class="mk-stall-detail" aria-live="polite"></div>' +
          '</section>' +
        '</aside>' +
      '</div>' +
      '<section class="mk-days">' +
        '<div class="mk-days-head"><button type="button" class="mk-btn mk-btn-strong mk-run6" data-s="run6"></button>' +
          '<p class="mk-note mk-run6-note" data-s="run6Note"></p></div>' +
        '<div class="mk-progress" hidden><div class="mk-progress-bar"></div></div>' +
        '<p class="mk-run6-status" aria-live="polite"></p>' +
        '<div class="mk-days-table"></div>' +
      '</section>' +
      '<p class="mk-sr" aria-live="polite"></p>';
    container.appendChild(root);
    Array.prototype.forEach.call(root.querySelectorAll('[data-s]'), function (n) { n.textContent = t(n.getAttribute('data-s')); });
    var q = function (s) { return root.querySelector(s); };
    refs = {
      day: q('.mk-day'), seed: q('.mk-seed'), seedInput: q('.mk-seed-input'), seedApply: q('.mk-seed-apply'),
      dec: q('.mk-dec'), decV: q('.mk-dec-v'), decSub: q('.mk-dec-sub'), decOpen: q('.mk-dec-open'), decPanel: q('.mk-dec-panel'), decInput: q('.mk-dec-input'),
      dayInfo: q('.mk-dayinfo-top'), dayInfo2: q('.mk-dayinfo-side'), error: q('.mk-error'),
      canvas: q('.mk-canvas'), toggle: q('.mk-toggle'), speed: q('.mk-speed'), clock: q('.mk-clock'),
      hours: q('.mk-tl-hours'), ticks: q('.mk-tl-ticks'), fill: q('.mk-tl-fill'), range: q('.mk-range'), marks: q('.mk-tl-marks'),
      vTime: q('.mk-v-time'), vRev: q('.mk-v-rev'), vWait: q('.mk-v-wait'), vSat: q('.mk-v-sat'), vIn: q('.mk-v-in'),
      result: q('.mk-result'), scores: q('.mk-scores'), profit: q('.mk-profit'), events: q('.mk-events'),
      stallList: q('.mk-stall-list'), stallDetail: q('.mk-stall-detail'),
      run6: q('.mk-run6'), progress: q('.mk-progress'), progressBar: q('.mk-progress-bar'), run6Status: q('.mk-run6-status'), daysTable: q('.mk-days-table'),
      sr: q('.mk-sr')
    };
    refs.speed.setAttribute('aria-label', t('speed'));
    SPEEDS.forEach(function (sp) {
      var b = el('button', 'mk-btn mk-sp', sp + '×');
      b.type = 'button'; b.setAttribute('data-sp', sp); b.setAttribute('aria-pressed', sp === speed ? 'true' : 'false');
      refs.speed.appendChild(b);
    });
    refs.range.max = String(TICKS / TPM);
    refs.range.setAttribute('aria-label', t('timeline'));
    buildTimelineScale();
    refs.decPanel.setAttribute('aria-label', t('decision.panel'));
    if (typeof App.decisionInput === 'function') {
      try { decEditor = App.decisionInput(refs.decInput, { onApplied: decisionApplied, onClose: function () { openDecision(false); refs.decOpen.focus(); } }); } catch (e) { if (window.console) console.error(e); }
    }
    if (App.decisionDraft) App.decisionDraft.on(updateDecisionStatus);
    refs.decOpen.addEventListener('click', function () { openDecision(refs.decPanel.hidden); });
    bind();
  }

  function bind() {
    refs.day.addEventListener('change', function () { App.set({ dayId: refs.day.value }); syncFromState(); });
    refs.seed.addEventListener('change', function () {
      if (refs.seed.value === 'other') {
        refs.seedInput.hidden = false; refs.seedApply.hidden = false;
        refs.seedInput.value = String(currentSeed()); refs.seedInput.focus();
        return;
      }
      refs.seedInput.hidden = true; refs.seedApply.hidden = true;
      App.set({ seed: parseInt(refs.seed.value, 10) }); syncFromState();
    });
    function applySeed() {
      var v = parseInt(refs.seedInput.value, 10);
      if (!isFinite(v) || v < 0) return;
      App.set({ seed: v }); syncFromState();
    }
    refs.seedApply.addEventListener('click', applySeed);
    refs.seedInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); applySeed(); } });
    refs.toggle.addEventListener('click', togglePlay);
    refs.speed.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sp]'); if (!b) return;
      speed = parseInt(b.getAttribute('data-sp'), 10);
      Array.prototype.forEach.call(refs.speed.children, function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); });
    });
    refs.range.addEventListener('input', function () {
      if (playing) setPlaying(false);
      requestSeek(parseInt(refs.range.value, 10) * TPM);
    });
    refs.canvas.addEventListener('click', function (e) {
      var r = refs.canvas.getBoundingClientRect();
      var hit = renderer.hitTest(e.clientX - r.left, e.clientY - r.top);
      select(hit === selected ? null : hit);
    });
    refs.canvas.addEventListener('mousemove', function (e) {
      var r = refs.canvas.getBoundingClientRect();
      refs.canvas.style.cursor = renderer.hitTest(e.clientX - r.left, e.clientY - r.top) ? 'pointer' : '';
    });
    refs.stallList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-slot]'); if (!b) return;
      var s = b.getAttribute('data-slot');
      select(s === selected ? null : s);
    });
    refs.events.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tick]'); if (!b) return;
      if (playing) setPlaying(false);
      seekTo(parseInt(b.getAttribute('data-tick'), 10));
      var sl = b.getAttribute('data-slot'); if (sl) select(sl);
    });
    refs.run6.addEventListener('click', runSixDays);
    refs.daysTable.addEventListener('click', function (e) {
      var b = e.target.closest('[data-day]'); if (!b) return;
      App.set({ dayId: b.getAttribute('data-day') }); syncFromState();
      refs.canvas.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      refs.canvas.focus({ preventScroll: true });
    });
    root.addEventListener('keydown', onKey);
  }

  function onKey(e) {
    var tg = e.target, tag = tg.tagName;
    var isRange = tg === refs.range;
    if (tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && !isRange) || tg.isContentEditable) return;
    if (tg.closest && tg.closest('.mk-dec-panel')) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' || e.key === 'Spacebar') {
      if (tag === 'BUTTON' || tag === 'SUMMARY' || tag === 'A') return;   // 按鈕用自己的空白鍵
      e.preventDefault(); togglePlay(); return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      nudge((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1));
      return;
    }
    if (e.key === 'Escape' && selected) { select(null); }
  }

  function updateToggle() {
    if (!refs.toggle) return;
    var done = simT >= TICKS;
    refs.toggle.textContent = playing ? t('pause') : (done ? t('replay') : t('play'));
    refs.toggle.setAttribute('aria-pressed', playing ? 'true' : 'false');
  }

  function buildDayOptions() {
    var list = days(), want = App.state.dayId, sel = refs.day;
    var cid = customId();
    var sig = list.map(function (d) { return d.id; }).join('|') + '#' + cid;
    if (sel.getAttribute('data-sig') !== sig) {
      sel.innerHTML = '';
      list.forEach(function (d) {
        var isCustom = d === App.state.customDay;
        var o = el('option', null, isCustom ? t('customDay') : (d.label || d.id));
        o.value = isCustom ? cid : d.id;
        sel.appendChild(o);
      });
      sel.setAttribute('data-sig', sig);
    }
    var d0 = dayById(want);
    sel.value = d0 ? (d0 === App.state.customDay ? cid : d0.id) : '';
  }
  function buildSeedOptions() {
    var sel = refs.seed;
    if (!sel.options.length) {
      Sim.OFFICIAL_SEEDS.forEach(function (s) { var o = el('option', null, String(s)); o.value = String(s); sel.appendChild(o); });
      var o2 = el('option', null, t('seedOther')); o2.value = 'other'; sel.appendChild(o2);
    }
    var s = currentSeed();
    if (Sim.OFFICIAL_SEEDS.indexOf(s) >= 0) { sel.value = String(s); refs.seedInput.hidden = true; refs.seedApply.hidden = true; }
    else { sel.value = 'other'; refs.seedInput.hidden = false; refs.seedApply.hidden = false; if (document.activeElement !== refs.seedInput) refs.seedInput.value = String(s); }
  }
  function updateDecisionStatus() {
    if (!mounted && !refs.dec) return;
    var eff = effectiveDecision(), st = App.state, draft = App.decisionDraft;
    var v, note, open;
    if (eff.mode === 'own') {
      v = st.decision.nickname ? t('decision.own', { nickname: st.decision.nickname }) : t('decision.ownNoName');
      var at = draft ? draft.appliedLabel() : '';
      note = t('decision.ownNote', { planned: num(st.precheck && st.precheck.budget ? st.precheck.budget.planned : 0), time: at ? t('decision.appliedAt', { time: at }) : '' });
      open = t('decision.change');
    } else if (eff.mode === 'fallback') { v = t('decision.failed'); note = t('decision.failedNote'); open = t('decision.fix'); }
    else { v = t('decision.baseline'); note = t('decision.baselineNote'); open = t('decision.open'); }
    if (draft && draft.dirty() && refs.decPanel.hidden) note += t('decision.dirty');
    refs.decV.textContent = v;
    refs.decSub.textContent = note;
    refs.decOpen.textContent = refs.decPanel.hidden ? open : t('decision.close');
    refs.dec.setAttribute('data-mode', eff.mode);
  }
  function openDecision(on) {
    refs.decPanel.hidden = !on;
    refs.decOpen.setAttribute('aria-expanded', on ? 'true' : 'false');
    updateDecisionStatus();
    if (on && decEditor && decEditor.focus) decEditor.focus();
  }
  // 編輯區按了「套用並重跑」：收起編輯區，上面那一格亮一下，並念出來（市集已經由 App 的 decision 事件重跑）
  function decisionApplied() {
    // 套用的這一份沒通過預審：市集仍跑範本方案。編輯區留著，檢查結果就在旁邊，改完再套用。
    if (effectiveDecision().mode === 'fallback') { updateDecisionStatus(); refs.sr.textContent = refs.decV.textContent; return; }
    openDecision(false);
    refs.dec.classList.remove('is-fresh'); void refs.dec.offsetWidth; refs.dec.classList.add('is-fresh');
    refs.sr.textContent = t('decision.appliedSr', { name: refs.decV.textContent });
    var top = refs.dec.getBoundingClientRect().top;
    if (top < 0) refs.dec.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    refs.decOpen.focus({ preventScroll: true });
  }
  function updateDayInfo() {
    var d = cur.day; if (!d) { refs.dayInfo.textContent = refs.dayInfo2.textContent = ''; return; }
    var people = (d.arrivals || []).reduce(function (a, b) { return a + b; }, 0);
    (d.groups || []).forEach(function (g) { people += g.size || 0; });
    var s = t('dayInfo', { temp: d.temp_c, rain: d.rain_mm, lighting: d.lighting || '—', people: num(people) });
    (d.groups || []).forEach(function (g) { s += t('dayGroup', { at: g.at, size: g.size }); });
    refs.dayInfo.textContent = refs.dayInfo2.textContent = (d === App.state.customDay ? t('customDay') : (d.label || d.id)) + ' · ' + s;
  }

  /* ---------- 時間軸 ---------- */
  function buildTimelineScale() {
    var total = TICKS;
    refs.hours.innerHTML = ''; refs.ticks.innerHTML = '';
    for (var i = 0; i <= NSLOTS; i++) {
      var tk = i * SLOT_T, pct = tk / total * 100;
      var tick = el('span', 'mk-tick' + ((tk / TPM) % 60 === 0 ? ' mk-tick-h' : ''));
      tick.style.left = pct + '%';
      refs.ticks.appendChild(tick);
      if ((tk / TPM) % 60 === 0) {
        var lab = el('span', 'mk-hour', hhmm(tk));
        lab.style.left = pct + '%';
        if (i === 0) lab.classList.add('mk-hour-first'); if (i === NSLOTS) lab.classList.add('mk-hour-last');
        else if ((tk / TPM / 60) % 2 === 1) lab.classList.add('mk-hour-odd');
        refs.hours.appendChild(lab);
      }
    }
  }
  function renderMarkers() {
    refs.marks.innerHTML = '';
    var items = [];
    if (cur && cur.day && cur.day.lighting) items.push({ tick: Sim.timeToTick(cur.day.lighting), text: t('lighting') + ' ' + cur.day.lighting, cls: 'mk-mark-light' });
    var evs = preResult && preResult.events ? preResult.events : [];
    var seen = {};
    evs.forEach(function (ev) {
      if (TIMELINE_EVENTS.indexOf(ev.type) < 0) return;
      var key = ev.type + '@' + Math.floor(ev.tick / (5 * TPM));
      if (seen[key]) return; seen[key] = 1;
      items.push({ tick: ev.tick, text: t('ev.short.' + ev.type), cls: 'mk-mark-ev', title: eventText(ev) });
    });
    // 文字不重疊：每一列記住最右邊用到哪裡，放不下就換下一列，最多兩列，再放不下只畫刻度
    var rows = [-1e9, -1e9], W = refs.marks.clientWidth || 600;
    items.sort(function (a, b) { return a.tick - b.tick; });
    items.forEach(function (it) {
      var pct = it.tick / TICKS * 100, px = pct / 100 * W;
      var m = el('span', 'mk-mark ' + it.cls);
      m.style.left = pct + '%';
      if (it.title) m.title = it.title;
      var w = it.text.length * 12.5 + 8, right = pct > 88, left = right ? px - w : px, row = -1;
      for (var r = 0; r < rows.length; r++) if (left > rows[r] + 8) { row = r; break; }
      if (row >= 0) {
        var lab = el('span', 'mk-mark-t', it.text);
        if (right) lab.classList.add('mk-mark-t-r');
        m.appendChild(lab); m.classList.add('mk-row' + row);
        rows[row] = left + w;
      }
      refs.marks.appendChild(m);
    });
  }

  /* ---------- 右側數據 ---------- */
  function updatePanel(force) {
    if (!nowValid) return;
    var tk = Math.round(simT), v = nowS, tt = v.totals;
    var time = hhmm(Math.floor(simT));
    refs.vTime.textContent = time; refs.clock.textContent = time;
    refs.vRev.textContent = money(tt.revenue);
    refs.vWait.textContent = tt.avg_wait_s ? minsec(tt.avg_wait_s) : '—';
    refs.vSat.textContent = tt.avg_satisfaction10 ? tenth(tt.avg_satisfaction10) : '—';
    refs.vIn.textContent = t('unit.people', { n: num(v.visitors.n) });
    var minute = Math.floor(simT / TPM);
    if (document.activeElement !== refs.range || force) refs.range.value = String(minute);
    refs.range.setAttribute('aria-valuetext', time);
    refs.fill.style.width = (simT / TICKS * 100) + '%';
    refs.canvas.setAttribute('aria-label', t('canvasLabel', { time: time }));
    updateStallList();
    renderStallDetail();
    var slot = Math.min(NSLOTS, Math.floor(tk / SLOT_T));
    if (slot !== lastSummarySlot) { lastSummarySlot = slot; refs.sr.textContent = summaryText(time); }
  }
  function statusWords(st, d) {
    var out = [];
    if (!st) return out;
    if (st.suspended) out.push(t('status.suspended'));
    else if (st.tripped) out.push(t('status.tripped'));
    else if (!st.open) out.push(t('status.closed'));
    if (d && st.stock && d.menu.some(function (m) { return st.stock[m.item] === 0; })) out.push(t('status.stockout'));
    if (st.queue_closed) out.push(t('status.queueClosed'));
    if (st.second_window) out.push(t('status.secondWindow'));
    return out;
  }
  function stallState(slot) {
    for (var i = 0; i < nowS.stalls.length; i++) if (nowS.stalls[i].slot === slot) return nowS.stalls[i];
    return null;
  }
  function buildStallList() {
    refs.stallList.innerHTML = '';
    WORLD.slots.forEach(function (sl) {
      var d = stallDef(sl.id);
      var li = el('li');
      var b = el('button', 'mk-stall');
      b.type = 'button'; b.setAttribute('data-slot', sl.id); b.setAttribute('aria-pressed', sl.id === selected ? 'true' : 'false');
      b.appendChild(el('span', 'mk-stall-id', sl.id));
      b.appendChild(el('span', 'mk-stall-name', d ? (typeNames[d.type] || d.type) : ''));
      b.appendChild(el('span', 'mk-stall-st'));
      b.appendChild(el('span', 'mk-stall-q'));
      li.appendChild(b); refs.stallList.appendChild(li);
    });
  }
  function updateStallList() {
    Array.prototype.forEach.call(refs.stallList.querySelectorAll('[data-slot]'), function (b) {
      var slot = b.getAttribute('data-slot'), st = stallState(slot), d = stallDef(slot);
      var q = st ? st.queue_len : 0;
      b.querySelector('.mk-stall-q').textContent = q ? t('queueShort', { n: q }) : '';
      b.querySelector('.mk-stall-st').textContent = statusWords(st, d).join('、');
      b.setAttribute('aria-pressed', slot === selected ? 'true' : 'false');
    });
  }
  function select(slot) {
    selected = slot || null;
    renderer.setSelected(selected);
    drawNow(); updateStallList(); renderStallDetail();
  }
  function renderStallDetail() {
    var box = refs.stallDetail;
    if (!selected) {
      if (box.getAttribute('data-for') !== '') { box.innerHTML = ''; box.appendChild(el('p', 'mk-note', t('stall.none'))); box.setAttribute('data-for', ''); }
      return;
    }
    var st = stallState(selected), d = stallDef(selected), sl = null;
    WORLD.slots.forEach(function (x) { if (x.id === selected) sl = x; });
    var si = slotIndexAt(Math.floor(simT));
    var rows = [];
    rows.push([t('stall.queue'), t('unit.people', { n: st ? st.queue_len : 0 })]);
    rows.push([t('stall.overflow'), t('unit.people', { n: st ? st.overflow : 0 })]);
    if (d) d.menu.forEach(function (m, i) {
      rows.push([i === 0 ? t('stall.stock') : '', (itemNames[m.item] || m.item) + ' ' + (st && st.stock[m.item] != null ? num(st.stock[m.item]) : '—')]);
    });
    var words = statusWords(st, d);
    rows.push([t('stall.status'), words.length ? words.join('、') : t('status.open')]);
    if (d) rows.push([t('stall.staff'), t('stall.staffVal', { n: d.staff[si], slot: hhmm(si * SLOT_T) + '–' + hhmm((si + 1) * SLOT_T) })]);
    if (d && sl && sl.lanes[d.queue]) rows.push([t('stall.lane'), d.queue + ' · ' + (sl.lanes[d.queue].lane || '')]);
    var html = '<h4 class="mk-h4"><span class="mk-mono">' + esc(selected) + '</span> ' + esc(d ? (typeNames[d.type] || d.type) : '') + '</h4><dl class="mk-kv">';
    rows.forEach(function (r) { html += '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; });
    html += '</dl>';
    if (box.getAttribute('data-html') !== html) { box.innerHTML = html; box.setAttribute('data-html', html); }
    box.setAttribute('data-for', selected);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function summaryText(time) {
    var v = nowS, best = null;
    v.stalls.forEach(function (st) { if (st.queue_len > 0 && (!best || st.queue_len > best.queue_len)) best = st; });
    var queue = best ? t('srQueue', { slot: best.slot, name: (stallDef(best.slot) ? typeNames[stallDef(best.slot).type] : ''), n: best.queue_len }) : t('srNoQueue');
    var crowd = '', top = null;
    v.segments.forEach(function (g) { if (g.density_pct > 60 && (!top || g.density_pct > top.density_pct)) top = g; });
    if (top) crowd = t('srCrowd', { seg: top.id, pct: top.density_pct });
    var fire = v.fire_lanes.some(function (f) { return f.blocked; }) ? t('srFire') : t('srFireOk');
    return t('srSummary', { time: time, people: num(v.visitors.n), queue: queue, crowd: crowd, fire: fire });
  }

  /* ---------- 當天結果 ---------- */
  function eventText(ev) {
    var key = 'ev.' + ev.type, s = t(key, { slot: ev.slot || '', circuit: ev.circuit || '', item: itemNames[ev.item] || ev.item || '', qty: ev.qty != null ? ev.qty : '' });
    return s === 'market.' + key ? ev.type : s;
  }
  function scoreRows(score) {
    var w = Sim.SCORING.weights10;
    return [
      ['profit', score.profit10, w.profit], ['satisfaction', score.satisfaction10, w.satisfaction],
      ['safety', score.safety10, w.safety], ['waste', score.waste10, w.waste]
    ];
  }
  function renderResult() {
    var r = finalResult; if (!r) return;
    refs.result.hidden = false;
    var html = '';
    scoreRows(r.score).forEach(function (x) {
      html += '<div><dt>' + esc(t('score.' + x[0])) + '</dt><dd><span class="mk-num">' + tenth(x[1]) + '</span><span class="mk-of"> / ' + (x[2] / 10) + '</span></dd></div>';
    });
    var full = Sim.SCORING.weights10; var max = (full.profit + full.satisfaction + full.safety + full.waste) / 10;
    html += '<div class="mk-score-total"><dt>' + esc(t('score.total')) + '</dt><dd><span class="mk-num">' + tenth(r.score.total10) + '</span><span class="mk-of"> / ' + max + '</span></dd></div>';
    refs.scores.innerHTML = html;
    refs.profit.innerHTML = esc(t('netProfit')) + ' <span class="mk-num">' + esc(money(r.money.profit)) + '</span>';
    refs.events.innerHTML = '';
    // 同一件事（同類型、同攤、同品項、同迴路）5 分鐘內重複的只列第一次
    var lastAt = {};
    var evs = (r.events || []).filter(function (ev) {
      if (LIST_EVENTS.indexOf(ev.type) < 0) return false;
      var k = ev.type + '|' + (ev.slot || '') + '|' + (ev.item || '') + '|' + (ev.circuit || '');
      var dup = lastAt[k] != null && ev.tick - lastAt[k] < 5 * TPM;
      lastAt[k] = ev.tick;
      return !dup;
    });
    if (!evs.length) { refs.events.appendChild(el('li', 'mk-note', t('eventsNone'))); return; }
    evs.forEach(function (ev) {
      var li = el('li'), b = el('button', 'mk-ev');
      b.type = 'button'; b.setAttribute('data-tick', ev.tick); if (ev.slot) b.setAttribute('data-slot', ev.slot);
      b.appendChild(el('span', 'mk-ev-t', (ev.time || Sim.tickToTime(ev.tick)).slice(0, 5)));
      b.appendChild(el('span', 'mk-ev-d', eventText(ev)));
      li.appendChild(b); refs.events.appendChild(li);
    });
  }

  /* ---------- 跑完去年 6 天 ---------- */
  function dayRunKey() { return cur ? cur.decision : null; }
  function markDayRunsStale() {
    if (!dayRuns) return;
    var stale = dayRunsKey !== dayRunKey();
    refs.run6Status.textContent = stale ? t('run6Stale') : '';
    Array.prototype.forEach.call(refs.daysTable.querySelectorAll('tr[data-row]'), function (tr) {
      tr.classList.toggle('is-current', tr.getAttribute('data-row') === (cur.day && cur.day.id));
    });
  }
  function runSixDays() {
    if (dayRunning || typeof App.runDays !== 'function') return;
    var list = ((window.MARKET_DATA && window.MARKET_DATA.days) || []).slice();
    var seeds = Sim.OFFICIAL_SEEDS.slice(), dec = cur.decision, total = list.length * seeds.length;
    dayRunning = true; refs.run6.disabled = true;
    refs.progress.hidden = false; refs.progressBar.style.width = '0%';
    refs.run6Status.textContent = t('run6Progress', { done: 0, total: total });
    var p;
    try {
      p = App.runDays(dec, list, seeds, function (a, b) {
        var done = typeof a === 'object' && a ? (a.done != null ? a.done : a.completed) : a;
        var tot = typeof a === 'object' && a ? (a.total || total) : (b || total);
        refs.progressBar.style.width = Math.min(100, done / tot * 100) + '%';
        refs.run6Status.textContent = t('run6Progress', { done: done, total: tot });
      });
    } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(function (out) {
      dayRuns = normalizeRuns(out, list); dayRunsKey = dec;
      renderDaysTable(list);
      refs.run6Status.textContent = t('run6Done');
      markDayRunsStale();
    }, function (e) {
      refs.run6Status.textContent = t('error', { msg: (e && e.message) || String(e) });
    }).then(function () {
      dayRunning = false; refs.run6.disabled = false; refs.progress.hidden = true;
    });
  }
  // runDays 的回傳：每一天一個「各種子的 result 陣列」。也接受每天一個 result、{ results: [...] } 或以 day id 為 key 的物件。
  function normalizeRuns(out, list) {
    return list.map(function (d, i) {
      var x = Array.isArray(out) ? out[i] : (out && (out[d.id] || (out.days && out.days[i])));
      if (!x) return [];
      if (Array.isArray(x)) return x;
      if (x.results) return x.results;
      if (x.score) return [x];
      return [];
    });
  }
  function renderDaysTable(list) {
    var w = Sim.SCORING.weights10, keys = ['profit', 'satisfaction', 'safety', 'waste'];
    var html = '<table class="mk-table"><thead><tr><th scope="col">' + esc(t('col.day')) + '</th>';
    keys.forEach(function (k) { html += '<th scope="col" class="mk-r">' + esc(t('score.' + k)) + '<span class="mk-of"> /' + (w[k] / 10) + '</span></th>'; });
    html += '<th scope="col" class="mk-r">' + esc(t('score.total')) + '</th><th scope="col" class="mk-r">' + esc(t('netProfit')) + '</th><th scope="col"><span class="mk-vh">' + esc(t('run6Replay')) + '</span></th></tr></thead><tbody>';
    var totals = [];
    list.forEach(function (d, i) {
      var rs = dayRuns[i] || [], n = rs.length || 1;
      var avg = function (f) { var s = 0; rs.forEach(function (r) { s += f(r); }); return Math.round(s / n); };
      var tot = avg(function (r) { return r.score.total10; });
      totals.push(tot);
      html += '<tr data-row="' + esc(d.id) + '"><th scope="row">' + esc(d.label || d.id) + '</th>';
      html += '<td class="mk-r mk-num">' + tenth(avg(function (r) { return r.score.profit10; })) + '</td>';
      html += '<td class="mk-r mk-num">' + tenth(avg(function (r) { return r.score.satisfaction10; })) + '</td>';
      html += '<td class="mk-r mk-num">' + tenth(avg(function (r) { return r.score.safety10; })) + '</td>';
      html += '<td class="mk-r mk-num">' + tenth(avg(function (r) { return r.score.waste10; })) + '</td>';
      html += '<td class="mk-r mk-num mk-strong">' + tenth(tot) + '</td>';
      html += '<td class="mk-r mk-num">' + esc(money(avg(function (r) { return r.money.profit; }))) + '</td>';
      html += '<td class="mk-r"><button type="button" class="mk-btn mk-btn-sm" data-day="' + esc(d.id) + '">' + esc(t('run6Replay')) + '<span class="mk-vh"> ' + esc(d.label || d.id) + '</span></button></td></tr>';
    });
    var round10 = totals.length ? Sim.scoreRound(totals) : 0;
    html += '</tbody><tfoot><tr><th scope="row">' + esc(t('run6Round')) + '</th><td colspan="4" class="mk-note">' + esc(t('run6RoundNote')) + '</td>' +
      '<td class="mk-r mk-num mk-strong">' + tenth(round10) + '</td><td colspan="2"></td></tr></tfoot></table>';
    refs.daysTable.innerHTML = html;
  }

  /* ---------- 分頁介面 ---------- */
  function mount(container) {
    Sim = window.MarketSim;
    if (!Sim) { container.appendChild(el('p', 'mk-error', t('noEngine'))); return; }
    WORLD = Sim.WORLD;
    TICKS = WORLD.time.ticks;
    TPM = 60 / WORLD.time.tick_seconds;
    NSLOTS = WORLD.time.slots;
    SLOT_T = TICKS / NSLOTS;
    Sim.CATALOG.types.forEach(function (ty) { typeNames[ty.id] = ty.name; ty.items.forEach(function (it) { itemNames[it.id] = it.name; }); });
    build(container);
    refs.canvas.parentNode.style.aspectRatio = WORLD.size.w + ' / ' + WORLD.size.h;
    renderer = App.render.create(refs.canvas, WORLD, { onResize: function () { renderMarkers(); } });
    mounted = true;
    App.on('decision', function () { syncFromState(); });
    App.on('day', function () { syncFromState(); });
    App.on('seed', function () { syncFromState(); });
    syncFromState(true);
  }
  function show() {
    if (!mounted) return;
    visible = true;
    renderer.resize();
    syncFromState();
    renderMarkers();
    drawNow();
    if (playing) startLoop();
    else if (!reduceMotion && simT === 0 && !finalResult) setPlaying(true);
  }
  function hide() {
    visible = false;
    if (playing) { playing = false; updateToggle(); }
    stopLoop();
  }

  App.registerTab({ id: 'market', mount: mount, show: show, hide: hide });

  // 開發和量測用（不影響畫面）
  App._market = {
    get rafActive() { return !!rafId; },
    get playing() { return playing; },
    get simT() { return simT; },
    renderStats: function () { return renderer ? renderer.stats : null; },
    seekMinute: function (m) { if (playing) setPlaying(false); seekTo(m * TPM); },
    play: function () { setPlaying(true); }, pause: function () { setPlaying(false); },
    setSpeed: function (sp) { var b = refs.speed.querySelector('[data-sp="' + sp + '"]'); if (b) b.click(); }
  };
})();
