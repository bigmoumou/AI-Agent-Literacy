/* render.js — 市集的夜景（畫布，2.5D 假 3D）。
   MarketApp.render.create(canvas, world, opts) → { draw(prev, now, alpha), redraw(), resize(), hitTest(x, y), setStalls(list),
                                                   setSelected(slot), refreshTheme(), isCompact(), destroy(), stats }
   - 夜晚的聖誕市集：攤位的暖光灑在石板走道上，積雪的屋頂是月光下的冷色，遊客走進光裡會變亮、影子朝背光的方向拉長。
     場景永遠是夜晚，不跟著頁面的淺色／深色主題換。
   - 假 3D：平行斜投影，從東南方高處往西北看。
       畫面 x = 世界 x ＋（基準 y − 世界 y）× SX      （越北邊越往右偏，所以看得到攤位的東側牆）
       畫面 y = 世界 y × KY − 高度 × KZ
     北排攤位看得到正面的窗口；南排攤位看到背面、側牆和兩片屋頂，它朝走道的那一側不出簷，隊伍才看得到。
   - 地圖、攤位、走道、排隊帶、消防通道全部從 world（MarketSim.WORLD）讀，單位公尺；遊客座標是公寸（view 的格式）。
   - 效能：不會變的東西（地面、光暈、攤位、樹、串燈）先畫在兩張離屏畫布（遊客後面一張、前面一張），只有攤位亮滅改變、
     尺寸改變時才重畫；每一幀只貼兩張圖、畫遊客和幾行字。遊客用預先畫好的小圖。只在被呼叫 draw()/redraw() 時才畫，
     自己不跑 requestAnimationFrame。裝置像素比上限 2。光是靜止的，不閃爍。 */
(function () {
  'use strict';
  var App = window.MarketApp;
  if (!App) return;

  var KY = 0.74, KZ = 0.68, SX = 0.26;
  var PERSON_H = 1.72, CHILD_H = 1.08;

  /* ---------- 顏色 ---------- */
  var WARM = [255, 176, 92], WARM_CORE = [255, 238, 204], CRIMSON = [222, 84, 66], AMBER = [240, 181, 69];
  var TEXT = '#f5eedd', TEXT_DIM = 'rgba(245,238,221,0.62)', OUTLINE = 'rgba(7,10,19,0.88)';
  var COATS = [[70, 88, 128], [128, 64, 68], [58, 100, 82], [156, 122, 62], [100, 106, 124], [108, 82, 122], [172, 164, 150], [116, 86, 62]];
  var STRIPES = [[178, 74, 60], [56, 110, 84], [186, 140, 62], [74, 102, 158]];   // 布邊的條紋：磚紅、冬青綠、芥末黃、冬藍
  function rgb(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a == null ? 1 : a) + ')'; }
  function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function litc(c, lvl) {                      // 四階明暗：0 在暗處（偏冷），3 在燈下（偏暖）
    var k = [0.44, 0.66, 0.9, 1.1][lvl], w = [0, 0.05, 0.13, 0.22][lvl], cool = lvl === 0 ? 12 : 0;
    return [Math.min(255, c[0] * k + 255 * w), Math.min(255, c[1] * k + 198 * w), Math.min(255, c[2] * k + 124 * w + cool)];
  }
  function rng(seed) {                         // 只給裝飾用（雪點、樹上的燈），和模擬無關
    var a = seed >>> 0;
    return function () { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  }

  function create(canvas, world, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d');
    var back = document.createElement('canvas'), bctx = back.getContext('2d');     // 遊客後面
    var front = document.createElement('canvas'), fctx = front.getContext('2d');   // 遊客前面
    var W = world.size.w, H = world.size.h;
    var dpr = 1, cssW = 0, cssH = 0, s = 1, ox = 0, oy = 0, compact = false;
    var stallInfo = {}, selected = null, last = null;
    var idMap = new Int32Array(0), idMapVer = -1;
    var stats = { draws: 0, lastMs: 0, totalMs: 0, maxMs: 0, bakes: 0 };
    var staticDirty = true, lightSig = '', spriteScale = -1;
    var fontBody = '"Noto Sans TC", "Microsoft JhengHei", sans-serif', fontMono = '"JetBrains Mono", Consolas, monospace';
    var lights = [], sprites = null, glow = null;
    var order = new Int32Array(0), px = new Float32Array(0), py = new Float32Array(0), lv = new Uint8Array(0);
    var shx = new Float32Array(0), shy = new Float32Array(0), shk = new Float32Array(0);

    /* ---------- 世界裡的幾個固定位置（全部從 world 算，不寫死攤位數） ---------- */
    var aisleTop = Infinity, aisleBot = -Infinity;
    world.segments.forEach(function (g) { aisleTop = Math.min(aisleTop, g.rect.y); aisleBot = Math.max(aisleBot, g.rect.y + g.rect.h); });
    var YREF = (aisleTop + aisleBot) / 2;
    var northSlots = world.slots.filter(function (sl) { return sl.facing === 'south'; });   // 北排：面向南，看得到正面
    var southSlots = world.slots.filter(function (sl) { return sl.facing !== 'south'; });   // 南排：看到背面和屋頂
    var stallRight = 0;
    world.slots.forEach(function (sl) { stallRight = Math.max(stallRight, sl.rect.x + sl.rect.w); });
    var fireRight = stallRight;
    (world.fire_lanes || []).forEach(function (f) { fireRight = Math.max(fireRight, f.rect.x + f.rect.w); });
    var hasPlaza = W - fireRight > 10;
    var tree = hasPlaza ? { x: (fireRight + W) / 2 + 1, y: aisleTop - 6.6 } : null;
    var lamps = buildLamps();

    function buildLamps() {
      var out = [];
      function row(slots, y, north) {
        var xs = slots.map(function (sl) { return [sl.rect.x, sl.rect.x + sl.rect.w]; }).sort(function (a, b) { return a[0] - b[0]; });
        if (xs.length && xs[0][0] > 4) out.push({ x: xs[0][0] - 2.8, y: y, north: north });
        for (var i = 0; i + 1 < xs.length; i++) out.push({ x: (xs[i][1] + xs[i + 1][0]) / 2, y: y, north: north });
        var from = north ? fireRight + 2.6 : (xs.length ? xs[xs.length - 1][1] + 2.2 : 4);
        for (var x = from; x < W - 2; x += 7.4) out.push({ x: x, y: y, north: north });
      }
      row(northSlots, aisleTop - 0.8, true);
      row(southSlots, aisleBot + 0.8, false);
      return out;
    }
    function lampVisible(p) { return !compact || p.x < fireRight + 3; }

    /* ---------- 投影 ---------- */
    function ux(x, y) { return x + (YREF - y) * SX; }
    function uy(y, z) { return y * KY - (z || 0) * KZ; }
    function PX(x, y) { return ox + ux(x, y) * s; }
    function PY(y, z) { return oy + uy(y, z) * s; }
    function groundTransform(c) { c.setTransform(dpr * s, 0, -SX * dpr * s, dpr * KY * s, dpr * (ox + YREF * SX * s), dpr * oy); }
    function screenTransform(c) { c.setTransform(dpr, 0, 0, dpr, 0, 0); }
    function font(pxs, weight, mono) { return (weight || 400) + ' ' + pxs + 'px ' + (mono ? fontMono : fontBody); }
    function labelPx() { return Math.max(10.5, Math.min(14, s * 0.84)); }

    function readFonts() {
      var cs = getComputedStyle(canvas);
      fontBody = (cs.getPropertyValue('--font-body') || '').trim() || fontBody;
      fontMono = (cs.getPropertyValue('--font-mono') || '').trim() || fontMono;
    }

    function viewBox() {                       // 場景在「單位座標」裡佔的範圍
      var x1w = compact ? Math.min(W, fireRight + 3) : W, pts = [[-1.5, 0.5, 0], [x1w + 1.5, 0.5, 0], [-1.5, H - 1.2, 0], [x1w + 1.5, H - 1.2, 0]];
      northSlots.forEach(function (sl) { pts.push([sl.rect.x, sl.rect.y, 5.6], [sl.rect.x + sl.rect.w, sl.rect.y, 5.6]); });
      if (tree && !compact) pts.push([tree.x, tree.y, 13.6], [tree.x + 4.5, tree.y, 0]);
      var b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      pts.forEach(function (p) { var a = ux(p[0], p[1]), c = uy(p[1], p[2]); b.x0 = Math.min(b.x0, a); b.x1 = Math.max(b.x1, a); b.y0 = Math.min(b.y0, c); b.y1 = Math.max(b.y1, c); });
      return b;
    }
    function sizeCanvases() {
      var r = canvas.getBoundingClientRect();
      cssW = Math.max(1, r.width); cssH = Math.max(1, r.height);
      var pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
      [canvas, back, front].forEach(function (cv) { if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; } });
    }
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeCanvases();
      compact = cssW < 600;                    // 窄畫面只取攤位那一段（到消防通道為止），人才不會小到看不見
      var b = viewBox(), vw = b.x1 - b.x0, vh = b.y1 - b.y0;
      // 外框的長寬比跟著場景走（寬畫面和窄畫面取的範圍不同），不留黑邊
      var wrap = canvas.parentElement, ratio = (Math.round(vw * 100) / 100) + ' / ' + (Math.round(vh * 100) / 100);
      if (opts.fitWrapper !== false && wrap && wrap.style.aspectRatio !== ratio) { wrap.style.aspectRatio = ratio; sizeCanvases(); }
      s = Math.min(cssW / vw, cssH / vh);
      ox = (cssW - vw * s) / 2 - b.x0 * s; oy = (cssH - vh * s) / 2 - b.y0 * s;
      staticDirty = true;
    }

    /* ---------- 小工具 ---------- */
    function poly(c, pts, fill) {              // pts：[[x, y, z], …]（世界座標）
      c.beginPath();
      for (var i = 0; i < pts.length; i++) { var p = pts[i], a = PX(p[0], p[1]), b = PY(p[1], p[2]); if (i === 0) c.moveTo(a, b); else c.lineTo(a, b); }
      c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); }
    }
    function line3(c, a, b) { c.beginPath(); c.moveTo(PX(a[0], a[1]), PY(a[1], a[2])); c.lineTo(PX(b[0], b[1]), PY(b[1], b[2])); c.stroke(); }
    function vgrad(c, yTop, yBot, stops) { var g = c.createLinearGradient(0, yTop, 0, yBot); stops.forEach(function (st, i) { g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), st); }); return g; }
    function groundShadow(c, x, y, rx, ry, a) {  // 地上的柔和接觸影（世界座標的橢圓）
      c.save(); groundTransform(c);
      var g = c.createRadialGradient(x, y, 0, x, y, 1);
      g.addColorStop(0, 'rgba(0,0,0,' + a + ')'); g.addColorStop(0.7, 'rgba(0,0,0,' + a * 0.55 + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.translate(x, y); c.scale(rx, ry); c.translate(-x, -y);
      c.fillStyle = g; c.beginPath(); c.arc(x, y, 1, 0, Math.PI * 2); c.fill(); c.restore();
    }
    function pool(c, x, y, R, color, alpha, stretch) {   // 地上的一灘光（加色）
      c.save(); groundTransform(c); c.globalCompositeOperation = 'lighter';
      c.translate(x, y); c.scale(stretch || 1, 1); c.translate(-x, -y);
      var g = c.createRadialGradient(x, y, 0, x, y, R);
      g.addColorStop(0, rgb(color, alpha)); g.addColorStop(0.35, rgb(color, alpha * 0.55)); g.addColorStop(0.7, rgb(color, alpha * 0.16)); g.addColorStop(1, rgb(color, 0));
      c.fillStyle = g; c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill(); c.restore();
    }
    function makeGlow() {                              // 小燈泡的光暈（預先畫好，貼的時候用加色）
      var n = Math.max(8, Math.round(12 * dpr * Math.max(0.7, Math.min(1.5, s / 13))));
      var cv = document.createElement('canvas'); cv.width = cv.height = n * 2;
      var c = cv.getContext('2d'), g = c.createRadialGradient(n, n, 0, n, n, n);
      g.addColorStop(0, rgb(WARM_CORE, 0.95)); g.addColorStop(0.16, rgb(WARM, 0.5)); g.addColorStop(0.5, rgb(WARM, 0.12)); g.addColorStop(1, rgb(WARM, 0));
      c.fillStyle = g; c.fillRect(0, 0, n * 2, n * 2);
      return { cv: cv, r: n / dpr };
    }
    function halo(c, sx, sy, k) { c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow.cv, sx - glow.r * k, sy - glow.r * k, glow.r * 2 * k, glow.r * 2 * k); c.restore(); }
    function bulb(c, sx, sy, on, k) {
      k = k || 1;
      var r = Math.max(0.75, 0.07 * s * k);
      if (on) { halo(c, sx, sy, k); c.fillStyle = rgb(WARM_CORE); }
      else c.fillStyle = 'rgba(112,104,94,0.6)';
      c.beginPath(); c.arc(sx, sy, r, 0, Math.PI * 2); c.fill();
    }
    function textOutlined(c, txt, x, y, fill) {
      c.lineJoin = 'round'; c.lineWidth = 3.2; c.strokeStyle = OUTLINE; c.strokeText(txt, x, y);
      c.fillStyle = fill || TEXT; c.fillText(txt, x, y);
    }
    function isLit(st) { return !st || (st.open && !st.tripped && !st.suspended); }
    function stripeOf(sl) {
      var name = (stallInfo[sl.id] && stallInfo[sl.id].name) || sl.id, h = 0;
      for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
      return STRIPES[h % STRIPES.length];
    }

    /* ---------- 地面 ---------- */
    function drawGround(c) {
      screenTransform(c);
      c.fillStyle = vgrad(c, 0, cssH, ['#0b1120', '#080c16']); c.fillRect(0, 0, cssW, cssH);
      // 雪地：月光下的冷色，中間亮、四周暗
      c.save(); groundTransform(c);
      var gx = W / 2, gy = YREF;
      var sg = c.createRadialGradient(gx, gy, 2, gx, gy, W * 0.62);
      sg.addColorStop(0, '#1f2c4c'); sg.addColorStop(0.55, '#18223b'); sg.addColorStop(1, '#0f1627');
      c.fillStyle = sg; c.fillRect(-6, -4, W + 12, H + 8);
      // 雪面的起伏（固定的亂數，不會動）
      var rnd = rng(20261224), i;
      for (i = 0; i < 46; i++) {
        var mx = rnd() * (W + 6) - 3, my = rnd() * H, mr = 1.2 + rnd() * 3.2;
        if (my > aisleTop - 1.5 && my < aisleBot + 1.5) continue;
        var mg = c.createRadialGradient(mx, my, 0, mx, my, mr);
        mg.addColorStop(0, 'rgba(150,176,224,0.10)'); mg.addColorStop(1, 'rgba(150,176,224,0)');
        c.fillStyle = mg; c.beginPath(); c.arc(mx, my, mr, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = 'rgba(214,226,250,0.16)';
      for (i = 0; i < Math.round(W * H * 0.5); i++) {
        var wx = rnd() * (W + 6) - 3, wy = rnd() * H, r = 0.03 + rnd() * 0.05;
        if (wy > aisleTop - 0.3 && wy < aisleBot + 0.3) continue;
        c.fillRect(wx, wy, r, r);
      }
      // 走道：石板
      var x0 = -3, x1 = W + 3;
      var pg = c.createLinearGradient(0, aisleTop, 0, aisleBot);
      pg.addColorStop(0, '#232735'); pg.addColorStop(0.5, '#1d2130'); pg.addColorStop(1, '#232735');
      c.fillStyle = pg; c.fillRect(x0, aisleTop, x1 - x0, aisleBot - aisleTop);
      c.strokeStyle = 'rgba(8,10,18,0.5)'; c.lineWidth = 0.05; c.beginPath();
      var row = 0;
      for (var ry = aisleTop; ry < aisleBot - 0.01; ry += 1.25, row++) {
        c.moveTo(x0, ry); c.lineTo(x1, ry);
        for (var rx = x0 + (row % 2) * 1.25; rx < x1; rx += 2.5) { c.moveTo(rx, ry); c.lineTo(rx, Math.min(aisleBot, ry + 1.25)); }
      }
      c.stroke();
      c.strokeStyle = 'rgba(200,214,244,0.05)'; c.lineWidth = 0.03; c.beginPath();
      for (ry = aisleTop + 0.06; ry < aisleBot; ry += 1.25) { c.moveTo(x0, ry); c.lineTo(x1, ry); }
      c.stroke();
      // 走道兩側被踩實、堆起來的雪
      c.fillStyle = 'rgba(176,196,236,0.20)'; c.fillRect(x0, aisleTop - 0.45, x1 - x0, 0.45); c.fillRect(x0, aisleBot, x1 - x0, 0.45);
      c.fillStyle = 'rgba(214,226,250,0.20)'; c.fillRect(x0, aisleTop - 0.12, x1 - x0, 0.12); c.fillRect(x0, aisleBot, x1 - x0, 0.12);
      c.restore();
    }

    function drawFireLaneBase(c) {
      (world.fire_lanes || []).forEach(function (fl) {
        var r = fl.rect, y0 = Math.max(r.y, 0.6), y1 = r.y + r.h;
        c.save(); groundTransform(c);
        c.fillStyle = '#181c29'; c.fillRect(r.x, y0, r.w, y1 - y0);
        c.beginPath(); c.rect(r.x, y0, r.w, y1 - y0); c.clip();
        c.strokeStyle = 'rgba(232,190,92,0.15)'; c.lineWidth = 0.3; c.beginPath();
        for (var t = -r.h; t < r.w + r.h; t += 1.5) { c.moveTo(r.x + t, y1); c.lineTo(r.x + t + r.h, y0); }
        c.stroke(); c.restore();
        c.save(); groundTransform(c);
        c.strokeStyle = 'rgba(232,190,92,0.55)'; c.lineWidth = 0.1; c.beginPath();
        c.moveTo(r.x, y0); c.lineTo(r.x, y1); c.moveTo(r.x + r.w, y0); c.lineTo(r.x + r.w, y1); c.stroke(); c.restore();
        screenTransform(c);
        [r.x + 0.25, r.x + r.w - 0.25].forEach(function (bx) {            // 通道口的矮柱
          var by = y1 - 0.25, sx = PX(bx, by);
          groundShadow(c, bx, by, 0.4, 0.3, 0.5); screenTransform(c);
          c.fillStyle = '#c59c36'; c.fillRect(sx - 0.1 * s, PY(by, 0.95), 0.2 * s, PY(by) - PY(by, 0.95));
          c.fillStyle = '#23283a'; c.fillRect(sx - 0.1 * s, PY(by, 0.68), 0.2 * s, 0.17 * KZ * s);
          c.fillStyle = '#e8c668'; c.fillRect(sx - 0.1 * s, PY(by, 0.95), 0.2 * s, 1);
        });
        var label = fl.name || '', fp = Math.max(10, labelPx() - 0.5), lh = fp * 1.18;
        if (compact) {                               // 窄畫面：橫寫在通道口上方，不立牌（牌子會高出畫面）
          c.font = font(fp, 700); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
          textOutlined(c, label, PX(r.x + r.w / 2, y1 - 3.2), PY(y1 - 3.2), '#f1dba4');
          return;
        }
        // 立牌：「消防通道」直排
        var bx2 = r.x + r.w / 2, by2 = y0 + (y1 - y0) * 0.42, sx2 = PX(bx2, by2), top = PY(by2, 0.5) - lh * label.length - fp * 0.5, w = fp * 1.7;
        c.strokeStyle = '#121724'; c.lineWidth = Math.max(1.3, 0.1 * s); c.beginPath(); c.moveTo(sx2, PY(by2)); c.lineTo(sx2, PY(by2, 0.5)); c.stroke();
        c.fillStyle = '#2a2415'; c.fillRect(sx2 - w / 2, top, w, lh * label.length + fp * 0.5);
        c.fillStyle = 'rgba(232,190,92,0.9)'; c.fillRect(sx2 - w / 2, top, w, 1.5);
        c.font = font(fp, 700); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#f1dba4';
        for (var i = 0; i < label.length; i++) c.fillText(label[i], sx2, top + fp * 0.25 + lh * (i + 0.5));
      });
    }

    /* ---------- 燈柱、串燈、樹、小景 ---------- */
    var LAMP_H = 4.3;
    function drawLamp(c, p) {
      var sx = PX(p.x, p.y);
      groundShadow(c, p.x, p.y, 0.5, 0.35, 0.5); screenTransform(c);
      c.strokeStyle = '#10141f'; c.lineWidth = Math.max(1.5, 0.13 * s); c.lineCap = 'round';
      c.beginPath(); c.moveTo(sx, PY(p.y)); c.lineTo(sx, PY(p.y, LAMP_H)); c.stroke();
      c.strokeStyle = 'rgba(255,196,128,0.4)'; c.lineWidth = Math.max(0.6, 0.04 * s);
      c.beginPath(); c.moveTo(sx - 0.05 * s, PY(p.y, 0.5)); c.lineTo(sx - 0.05 * s, PY(p.y, LAMP_H - 0.5)); c.stroke();
      c.fillStyle = '#171c2a'; c.fillRect(sx - 0.24 * s, PY(p.y, LAMP_H + 0.16), 0.48 * s, 0.1 * s);
      c.fillStyle = 'rgba(214,226,250,0.7)'; c.fillRect(sx - 0.24 * s, PY(p.y, LAMP_H + 0.16) - Math.max(1, 0.06 * s), 0.48 * s, Math.max(1, 0.06 * s));
      bulb(c, sx, PY(p.y, LAMP_H - 0.12), true, 2.3);
    }
    function wire(c, a, b, sag, n, k) {          // 一段下垂的串燈
      c.strokeStyle = 'rgba(10,13,22,0.8)'; c.lineWidth = Math.max(0.7, 0.045 * s); c.beginPath();
      for (var i = 0; i <= 20; i++) {
        var t = i / 20, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t - sag * 4 * t * (1 - t);
        if (i === 0) c.moveTo(PX(x, y), PY(y, z)); else c.lineTo(PX(x, y), PY(y, z));
      }
      c.stroke();
      for (var j = 1; j < n; j++) {
        var u = j / n, bx = a[0] + (b[0] - a[0]) * u, by = a[1] + (b[1] - a[1]) * u, bz = a[2] + (b[2] - a[2]) * u - sag * 4 * u * (1 - u) - 0.09;
        bulb(c, PX(bx, by), PY(by, bz), true, k || 0.72);
      }
    }
    function drawStringLights(c, north) {       // 沿著一排燈柱拉一條；每隔一根橫跨走道拉一條（橫跨的畫在遊客前面）
      var rowL = lamps.filter(function (p) { return p.north === north && lampVisible(p); }).sort(function (a, b) { return a.x - b.x; });
      for (var i = 0; i + 1 < rowL.length; i++) {
        var a = rowL[i], b = rowL[i + 1], len = b.x - a.x;
        wire(c, [a.x, a.y, LAMP_H - 0.05], [b.x, b.y, LAMP_H - 0.05], Math.min(0.75, 0.2 + len * 0.045), Math.max(3, Math.round(len / (compact ? 1.9 : 1.35))));
      }
    }
    function drawCrossLights(c) {
      var n = lamps.filter(function (p) { return p.north && lampVisible(p); }).sort(function (a, b) { return a.x - b.x; });
      var so = lamps.filter(function (p) { return !p.north && lampVisible(p); }).sort(function (a, b) { return a.x - b.x; });
      n.forEach(function (a, i) {
        if (i % 2) return;
        var best = null; so.forEach(function (b) { if (!best || Math.abs(b.x - a.x - 3) < Math.abs(best.x - a.x - 3)) best = b; });
        if (best) { var len = Math.abs(best.y - a.y); wire(c, [a.x, a.y, LAMP_H - 0.05], [best.x, best.y, LAMP_H - 0.05], 0.85, Math.max(4, Math.round(len / (compact ? 2 : 1.45))), 0.66); }
      });
    }
    function drawFir(c, x, y, h, seed) {         // 小冷杉，枝上有雪
      var rnd = rng(seed), tiers = 4, half0 = h * 0.3;
      groundShadow(c, x + 0.2, y + 0.1, half0 * 1.25, half0 * 0.8, 0.5); screenTransform(c);
      c.fillStyle = '#2a1c13'; c.fillRect(PX(x, y) - 0.09 * s, PY(y, h * 0.2), 0.18 * s, PY(y) - PY(y, h * 0.2));
      for (var i = 0; i < tiers; i++) {
        var z0 = h * (0.14 + 0.2 * i), z1 = h * Math.min(1, 0.5 + 0.2 * i), half = half0 * (1 - i / (tiers + 0.4));
        var cx = PX(x, y), g = c.createLinearGradient(cx - half * s, 0, cx + half * s, 0);
        g.addColorStop(0, '#16302a'); g.addColorStop(0.5, '#1d4033'); g.addColorStop(1, '#0d1d1b');
        c.fillStyle = g; c.beginPath(); c.moveTo(cx - half * s, PY(y, z0)); c.quadraticCurveTo(cx, PY(y, z0 - 0.12), cx + half * s, PY(y, z0)); c.lineTo(cx, PY(y, z1)); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(206,220,246,' + (0.5 + rnd() * 0.2) + ')'; c.lineWidth = Math.max(1, 0.1 * s); c.lineCap = 'round';
        c.beginPath(); c.moveTo(cx - half * s * 0.82, PY(y, z0 + 0.05)); c.quadraticCurveTo(cx - half * s * 0.1, PY(y, z0 - 0.08), cx + half * s * 0.35, PY(y, z0 + 0.06)); c.stroke();
      }
    }
    function drawTree(c) {
      if (!tree || compact) return;
      var tx = tree.x, ty = tree.y, rnd = rng(1225), topZ = 11.2, base = 1.1, tiers = 7;
      pool(c, tx, ty + 1.0, 9.5, WARM, 0.34); screenTransform(c);
      groundShadow(c, tx + 0.6, ty + 0.3, 4.4, 2.6, 0.6); screenTransform(c);
      // 樹下一圈矮木欄和禮物盒
      c.fillStyle = '#3a2618'; c.fillRect(PX(tx, ty) - 0.4 * s, PY(ty, 1.4), 0.8 * s, PY(ty) - PY(ty, 1.4));
      var cx = PX(tx, ty);
      for (var i = 0; i < tiers; i++) {
        var f0 = i / tiers, z0 = base + (topZ - base) * f0 * 0.9, z1 = base + (topZ - base) * Math.min(1, (i + 1.7) / tiers), half = 4.0 * (1 - i / (tiers + 0.7));
        var g = c.createLinearGradient(cx - half * s, 0, cx + half * s, 0);
        g.addColorStop(0, '#153127'); g.addColorStop(0.45, '#22503b'); g.addColorStop(1, '#0c1c18');
        c.fillStyle = g; c.beginPath();
        c.moveTo(cx - half * s, PY(ty, z0)); c.quadraticCurveTo(cx - half * s * 0.5, PY(ty, z0 - 0.45), cx, PY(ty, z0 - 0.2)); c.quadraticCurveTo(cx + half * s * 0.5, PY(ty, z0 - 0.45), cx + half * s, PY(ty, z0));
        c.lineTo(cx, PY(ty, z1)); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(210,224,248,0.66)'; c.lineWidth = Math.max(1, 0.15 * s); c.lineCap = 'round';      // 枝上的雪
        c.beginPath(); c.moveTo(cx - half * s * 0.9, PY(ty, z0 + 0.1)); c.quadraticCurveTo(cx - half * s * 0.3, PY(ty, z0 - 0.3), cx + half * s * 0.3, PY(ty, z0 + 0.05)); c.stroke();
      }
      for (var k = 0; k < 64; k++) {            // 樹上的燈
        var f = rnd(), z = base + 0.35 + (topZ - base - 1.2) * f, hw = 3.7 * (1 - f) * 0.9, bx = (rnd() * 2 - 1) * hw;
        bulb(c, cx + bx * s, PY(ty, z), true, 0.6 + rnd() * 0.4);
      }
      var sy = PY(ty, topZ + 0.45), R = Math.max(3.2, 0.5 * s);   // 樹頂的星
      halo(c, cx, sy, 3.6);
      c.fillStyle = '#ffe9a8'; c.beginPath();
      for (var p = 0; p < 10; p++) { var ang = -Math.PI / 2 + p * Math.PI / 5, rr = p % 2 ? R * 0.45 : R; c.lineTo(cx + Math.cos(ang) * rr, sy + Math.sin(ang) * rr); }
      c.closePath(); c.fill();
      [[-2.2, 1.3, 0, 0.8], [1.7, 1.5, 1, 0.9], [-0.4, 2.1, 2, 0.7], [2.9, 0.6, 3, 0.6]].forEach(function (b) { gift(c, tx + b[0], ty + b[1], b[3], STRIPES[b[2]]); });
    }
    function gift(c, x, y, w, col) {
      var h = w * 0.8;
      groundShadow(c, x + 0.1, y + 0.05, w * 0.8, w * 0.5, 0.45); screenTransform(c);
      poly(c, [[x + w / 2, y, 0], [x + w / 2, y - w * 0.7, 0], [x + w / 2, y - w * 0.7, h], [x + w / 2, y, h]], rgb(mixc(col, [10, 12, 20], 0.55)));
      poly(c, [[x - w / 2, y, 0], [x + w / 2, y, 0], [x + w / 2, y, h], [x - w / 2, y, h]], rgb(mixc(col, [10, 12, 20], 0.2)));
      poly(c, [[x - w / 2, y, h], [x + w / 2, y, h], [x + w / 2, y - w * 0.7, h], [x - w / 2, y - w * 0.7, h]], rgb(mixc(col, [255, 240, 210], 0.18)));
      poly(c, [[x - 0.06, y, 0], [x + 0.06, y, 0], [x + 0.06, y, h], [x - 0.06, y, h]], 'rgba(246,232,198,0.85)');
    }
    function drawSnowman(c, x, y) {
      groundShadow(c, x + 0.25, y + 0.1, 0.9, 0.55, 0.5); screenTransform(c);
      var sx = PX(x, y);
      [[0.55, 0.5], [0.4, 1.25], [0.27, 1.82]].forEach(function (b) {
        var cy = PY(y, b[1]), r = b[0] * s;
        var g = c.createRadialGradient(sx - r * 0.35, cy - r * 0.35, r * 0.1, sx, cy, r);
        g.addColorStop(0, '#dfe8fa'); g.addColorStop(1, '#7f93bd');
        c.fillStyle = g; c.beginPath(); c.arc(sx, cy, r, 0, Math.PI * 2); c.fill();
      });
      c.fillStyle = rgb(STRIPES[0]); c.fillRect(sx - 0.3 * s, PY(y, 1.58), 0.6 * s, Math.max(1.5, 0.12 * s));          // 圍巾
      c.fillStyle = '#e08a3c'; c.beginPath(); c.moveTo(sx, PY(y, 1.84)); c.lineTo(sx + 0.3 * s, PY(y, 1.8)); c.lineTo(sx, PY(y, 1.76)); c.closePath(); c.fill();
      c.fillStyle = '#16131a'; c.fillRect(sx - 0.2 * s, PY(y, 2.3), 0.4 * s, 0.24 * KZ * s + 1); c.fillRect(sx - 0.3 * s, PY(y, 2.06), 0.6 * s, Math.max(1, 0.06 * s));
    }
    function drawCrates(c, x, y) {               // 攤位旁的木箱
      [[0, 0, 0.7], [0.75, 0.15, 0.55], [0.2, 0, 0.5, 0.7]].forEach(function (b) {
        var bx = x + b[0], by = y + b[1], w = b[2], z0 = b[3] || 0, h = w * 0.8;
        if (!z0) { groundShadow(c, bx + w / 2 + 0.15, by, w * 0.8, w * 0.5, 0.45); screenTransform(c); }
        poly(c, [[bx + w, by, z0], [bx + w, by - w * 0.8, z0], [bx + w, by - w * 0.8, z0 + h], [bx + w, by, z0 + h]], '#241912');
        poly(c, [[bx, by, z0], [bx + w, by, z0], [bx + w, by, z0 + h], [bx, by, z0 + h]], '#4a3323');
        poly(c, [[bx, by, z0 + h], [bx + w, by, z0 + h], [bx + w, by - w * 0.8, z0 + h], [bx, by - w * 0.8, z0 + h]], 'rgba(206,220,246,0.85)');
      });
    }
    function drawBackFence(c) {                  // 場地北緣的矮木欄，上面掛一串小燈
      var y = 0.9, xEnd = compact ? fireRight + 3 : W + 1, x;
      c.strokeStyle = '#151a27'; c.lineWidth = Math.max(1, 0.09 * s);
      for (x = -1; x <= xEnd; x += 3) { c.beginPath(); c.moveTo(PX(x, y), PY(y)); c.lineTo(PX(x, y), PY(y, 1.15)); c.stroke(); }
      c.strokeStyle = 'rgba(21,26,39,0.9)'; c.beginPath(); c.moveTo(PX(-1, y), PY(y, 0.95)); c.lineTo(PX(xEnd, y), PY(y, 0.95)); c.moveTo(PX(-1, y), PY(y, 0.5)); c.lineTo(PX(xEnd, y), PY(y, 0.5)); c.stroke();
      c.fillStyle = 'rgba(206,220,246,0.5)'; c.fillRect(PX(-1, y), PY(y, 0.95) - Math.max(1, 0.07 * s), (xEnd + 1) * s, Math.max(1, 0.07 * s));
      for (x = -0.4; x < xEnd; x += (compact ? 2.4 : 1.5)) bulb(c, PX(x, y), PY(y, 1.05 - 0.1 * Math.abs(((x + 1) % 3) - 1.5)), true, 0.5);
    }
    function drawWreath(c, sx, sy, r) {          // 聖誕花環（畫面座標）
      c.strokeStyle = '#1f4a36'; c.lineWidth = Math.max(1.6, r * 0.5); c.beginPath(); c.arc(sx, sy, r, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(86,150,110,0.7)'; c.lineWidth = Math.max(0.8, r * 0.16); c.beginPath(); c.arc(sx, sy, r, Math.PI * 1.05, Math.PI * 1.75); c.stroke();
      c.fillStyle = '#c0483c';
      c.beginPath(); c.arc(sx, sy + r, Math.max(1, r * 0.32), 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(sx - r * 0.7, sy - r * 0.6, Math.max(0.7, r * 0.2), 0, Math.PI * 2); c.arc(sx + r * 0.75, sy - r * 0.45, Math.max(0.7, r * 0.2), 0, Math.PI * 2); c.fill();
    }
    function drawGarland(c, xa, xb, y, z, n) {   // 屋簷下的冬青彩帶：一段一段下垂，接點有紅果
      c.strokeStyle = '#255a40'; c.lineWidth = Math.max(1.4, 0.13 * s); c.lineCap = 'round'; c.beginPath();
      var w = (xb - xa) / n, i;
      for (i = 0; i < n; i++) {
        var a = PX(xa + i * w, y), b = PX(xa + (i + 1) * w, y), top = PY(y, z);
        c.moveTo(a, top); c.quadraticCurveTo((a + b) / 2, top + 0.34 * KZ * s, b, top);
      }
      c.stroke();
      c.fillStyle = '#c0483c';
      for (i = 1; i < n; i++) { c.beginPath(); c.arc(PX(xa + i * w, y), PY(y, z) + 0.02 * s, Math.max(1, 0.085 * s), 0, Math.PI * 2); c.fill(); }
    }
    function drawBackdrop(c) {                   // 場地北邊遠處的小屋剪影，窗裡有燈
      var rnd = rng(4242), y = -2.6, xEnd = compact ? fireRight + 6 : W + 6, x = -5;
      while (x < xEnd) {
        var w = 3.2 + rnd() * 3.4, h = 2.6 + rnd() * 2.2, rh = 1.2 + rnd() * 1.3;
        var x0p = PX(x, y), x1p = PX(x + w, y), base = PY(y), top = PY(y, h), peak = PY(y, h + rh);
        c.fillStyle = '#0d1424'; c.beginPath(); c.moveTo(x0p, base); c.lineTo(x0p, top); c.lineTo((x0p + x1p) / 2, peak); c.lineTo(x1p, top); c.lineTo(x1p, base); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(150,172,214,0.42)'; c.lineWidth = Math.max(1, 0.1 * s); c.lineJoin = 'round';      // 屋頂的雪
        c.beginPath(); c.moveTo(x0p - 0.1 * s, top + 0.5); c.lineTo((x0p + x1p) / 2, peak); c.lineTo(x1p + 0.1 * s, top + 0.5); c.stroke();
        var nw = 1 + Math.floor(rnd() * 2.2);
        for (var k = 0; k < nw; k++) {
          var wx = x0p + (x1p - x0p) * (0.24 + 0.5 * k / Math.max(1, nw - 1 || 1)) + (nw === 1 ? (x1p - x0p) * 0.22 : 0), wy = PY(y, h * (0.42 + rnd() * 0.2));
          c.fillStyle = 'rgba(255,196,120,0.78)'; c.fillRect(wx, wy, Math.max(1.5, 0.3 * s), Math.max(1.5, 0.34 * s));
          halo(c, wx + 0.15 * s, wy + 0.17 * s, 0.7);
        }
        x += w + 0.4 + rnd() * 2.6;
      }
    }
    function drawBarrel(c, x, y) {               // 立食的木桶桌
      groundShadow(c, x + 0.1, y + 0.05, 0.7, 0.45, 0.5); screenTransform(c);
      var sx = PX(x, y), w = 0.36 * s;
      c.fillStyle = vgrad(c, PY(y, 1.0), PY(y), ['#5a3d28', '#33221a']); c.fillRect(sx - w, PY(y, 1.0), w * 2, PY(y) - PY(y, 1.0));
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(sx - w, PY(y, 0.72), w * 2, Math.max(1, 0.05 * s)); c.fillRect(sx - w, PY(y, 0.3), w * 2, Math.max(1, 0.05 * s));
      c.fillStyle = '#7a5536'; c.beginPath(); c.ellipse(sx, PY(y, 1.04), 0.5 * s, 0.5 * s * KY * 0.62, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,220,160,0.55)'; c.beginPath(); c.ellipse(sx - 0.08 * s, PY(y, 1.06), 0.1 * s, 0.06 * s, 0, 0, Math.PI * 2); c.fill();
    }
    function drawSignpost(c, x, y, txt) {
      var sx = PX(x, y), fp = Math.max(10, labelPx() - 1);
      c.font = font(fp, 700); var w = c.measureText(txt).width + fp * 0.9, h = fp * 1.55, by = PY(y, 2.6);
      groundShadow(c, x, y, 0.35, 0.25, 0.45); screenTransform(c);
      c.strokeStyle = '#121724'; c.lineWidth = Math.max(1.3, 0.1 * s); c.beginPath(); c.moveTo(sx, PY(y)); c.lineTo(sx, by + h); c.stroke();
      c.fillStyle = '#2b1e16'; c.fillRect(sx - w / 2, by, w, h);
      c.fillStyle = 'rgba(214,226,250,0.75)'; c.fillRect(sx - w / 2, by - Math.max(1, 0.07 * s), w, Math.max(1, 0.07 * s));
      c.font = font(fp, 700); c.fillStyle = TEXT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, sx, by + h / 2 + 0.5);
    }

    /* ---------- 排隊帶的繩子和立柱 ---------- */
    function drawRope(c, sl, path) {
      var north = sl.facing === 'south', off = north ? 0.6 : -0.6;
      var pts = path.map(function (p, i) {
        var q = path[Math.min(i + 1, path.length - 1)], r0 = path[Math.max(i - 1, 0)];
        var horiz = Math.abs(q[0] - r0[0]) >= Math.abs(q[1] - r0[1]);
        return horiz ? [p[0], p[1] + off] : [p[0] + 0.6, p[1]];
      });
      c.strokeStyle = 'rgba(206,160,88,0.6)'; c.lineWidth = Math.max(0.8, 0.05 * s); c.beginPath();
      pts.forEach(function (p, i) { var a = PX(p[0], p[1]), b = PY(p[1], 0.9); if (i === 0) c.moveTo(a, b); else c.lineTo(a, b); });
      c.stroke();
      [pts[0], pts[pts.length - 1]].forEach(function (p) {
        var sx = PX(p[0], p[1]);
        c.strokeStyle = '#8a7350'; c.lineWidth = Math.max(1, 0.07 * s); c.beginPath(); c.moveTo(sx, PY(p[1])); c.lineTo(sx, PY(p[1], 0.95)); c.stroke();
        c.fillStyle = '#dcb876'; c.beginPath(); c.arc(sx, PY(p[1], 0.98), Math.max(1, 0.085 * s), 0, Math.PI * 2); c.fill();
      });
    }

    /* ---------- 攤位（木屋：兩片積雪的屋頂、東側山牆、正面或背面） ---------- */
    function snowFace(c, pts, bright, warm) {
      var minY = Infinity, maxY = -Infinity;
      pts.forEach(function (p) { var y = PY(p[1], p[2]); minY = Math.min(minY, y); maxY = Math.max(maxY, y); });
      var top = bright ? [176, 194, 228] : [108, 126, 168], bot = bright ? [112, 132, 178] : [70, 86, 126];
      if (warm) { top = mixc(top, WARM, warm * 0.5); bot = mixc(bot, WARM, warm * 0.2); }
      poly(c, pts, vgrad(c, minY, maxY, [rgb(top), rgb(bot)]));
    }
    function valance(c, xa, xb, y, z, drop, stripe, bright) {       // 屋簷下垂的條紋布邊（扇形下緣），xa、xb 是世界座標
      var n = Math.max(4, Math.round((xb - xa) / 0.62)), w = (xb - xa) / n, yTop = PY(y, z), d = drop * KZ * s;
      for (var i = 0; i < n; i++) {
        var col = i % 2 ? stripe : [238, 226, 200], a = PX(xa + i * w, y), b = PX(xa + (i + 1) * w, y);
        c.fillStyle = rgb(mixc([12, 14, 22], col, bright));
        c.beginPath(); c.moveTo(a, yTop); c.lineTo(b, yTop); c.lineTo(b, yTop + d * 0.5); c.arc((a + b) / 2, yTop + d * 0.5, (b - a) / 2, 0, Math.PI); c.closePath(); c.fill();
      }
    }
    function drawSign(c, cx, by, sl, big) {          // 木招牌：位置代號＋攤位名稱。by 是招牌下緣
      var info = stallInfo[sl.id] || {}, fp = labelPx() + (big ? 0.5 : 0);
      var id = sl.id, name = compact ? '' : (info.name || '');
      c.font = font(fp, 700); var wId = c.measureText(id).width;
      c.font = font(fp, 500); var wName = name ? c.measureText(name).width + fp * 0.42 : 0;
      var w = wId + wName + fp * 1.1, h = fp * 1.56, x = cx - w / 2, y = by - h;
      c.fillStyle = '#20150e'; c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,214,150,0.22)'; c.fillRect(x, y, w, 1.5);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x, y + h - 1.5, w, 1.5);
      c.textBaseline = 'middle'; c.textAlign = 'left';
      c.font = font(fp, 700); c.fillStyle = '#f2b94a'; c.fillText(id, x + fp * 0.55, y + h / 2 + 0.5);
      if (name) { c.font = font(fp, 500); c.fillStyle = TEXT; c.fillText(name, x + fp * 0.55 + wId + fp * 0.42, y + h / 2 + 0.5); }
      return { x: x, y: y, w: w, h: h };
    }
    function planks(c, pts, n, alpha) {             // 木板的縫：在四邊形裡畫 n 條豎線
      c.strokeStyle = 'rgba(0,0,0,' + alpha + ')'; c.lineWidth = 1; c.beginPath();
      for (var i = 1; i < n; i++) {
        var t = i / n, a = [pts[0][0] + (pts[1][0] - pts[0][0]) * t, pts[0][1] + (pts[1][1] - pts[0][1]) * t, pts[0][2]], b = [a[0], a[1], pts[2][2]];
        c.moveTo(Math.round(PX(a[0], a[1])) + 0.5, PY(a[1], a[2])); c.lineTo(Math.round(PX(b[0], b[1])) + 0.5, PY(b[1], b[2]));
      }
      c.stroke();
    }
    function drawHut(c, sl, st) {
      var r = sl.rect, x0 = r.x, x1 = r.x + r.w, y0 = r.y, y1 = r.y + r.h, ym = (y0 + y1) / 2;
      var front = sl.facing === 'south', on = isLit(st), stripe = stripeOf(sl);
      var Hw = front ? 2.75 : 2.3, Hr = front ? 3.7 : 3.15, ov = 0.38, eaveZ = Hw - 0.08;
      var nOv = front ? ov : 0.06;                 // 南排朝走道（北）那一側不出簷
      groundShadow(c, (x0 + x1) / 2 + 0.5, ym, r.w * 0.66, r.h * 0.78, 0.62); screenTransform(c);
      // 東側的山牆
      var east = [[x1, y1, 0], [x1, y0, 0], [x1, y0, Hw], [x1, ym, Hr - 0.06], [x1, y1, Hw]];
      poly(c, east, vgrad(c, PY(y0, Hr), PY(y1), on && front ? ['#2b1e16', '#4a3222'] : ['#241a14', '#33241a']));
      planks(c, [[x1, y1, 0], [x1, y0, 0], [x1, y0, Hw]], Math.round(r.h * 2), 0.28);
      // 朝南的牆（北排是正面，南排是背面）
      var wallTop = PY(y1, Hw), base = PY(y1), wx = PX(x0, y1), ww = r.w * s;
      if (front) {
        poly(c, [[x0, y1, 0], [x1, y1, 0], [x1, y1, Hw], [x0, y1, Hw]], vgrad(c, wallTop, base, on ? ['#3d291c', '#70482b', '#84582f'] : ['#1a1411', '#221914']));
        planks(c, [[x0, y1, 0], [x1, y1, 0], [x1, y1, Hw]], Math.round(r.w * 2), 0.22);
        // 窗口
        var z0 = 0.95, z1 = 2.08, gx = PX(x0 + 0.8, y1), gw = (r.w - 1.6) * s, gt = PY(y1, z1), gb = PY(y1, z0);
        if (on) {
          var wg = c.createRadialGradient(gx + gw / 2, gb, gw * 0.04, gx + gw / 2, gb, gw * 0.64);
          wg.addColorStop(0, '#fff3d4'); wg.addColorStop(0.4, '#ffc46a'); wg.addColorStop(1, '#b65a1f');
          c.fillStyle = wg;
        } else c.fillStyle = '#0f0c0a';
        c.fillRect(gx, gt, gw, gb - gt);
        var people = (st && st.second_window) ? 2 : 1;               // 顧攤的人（剪影）
        c.fillStyle = on ? 'rgba(78,40,16,0.85)' : 'rgba(38,30,26,0.9)';
        for (var p = 0; p < people; p++) {
          var vx = gx + gw * (people === 1 ? 0.5 : (p ? 0.7 : 0.3)), hr = Math.max(1.2, 0.18 * s);
          c.beginPath(); c.arc(vx, gb - (gb - gt) * 0.6, hr, 0, Math.PI * 2); c.fill();
          c.fillRect(vx - hr * 1.5, gb - (gb - gt) * 0.4, hr * 3, (gb - gt) * 0.4);
        }
        if (on) {                                                    // 窗框上掛的一串東西
          c.fillStyle = 'rgba(90,46,18,0.8)';
          for (var k = 0; k < 7; k++) { var hx = gx + gw * (0.08 + 0.84 * k / 6); if (Math.abs(hx - (gx + gw / 2)) < gw * 0.12) continue; c.fillRect(hx - 0.07 * s, gt, 0.14 * s, (gb - gt) * 0.3); }
        }
        if (st && st.suspended) {                                    // 停業：拉下的木板
          c.fillStyle = '#281c15'; c.fillRect(gx, gt, gw, gb - gt);
          c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 1; c.beginPath();
          for (var q = 1; q < 4; q++) { var qy = Math.round(gt + (gb - gt) * q / 4) + 0.5; c.moveTo(gx, qy); c.lineTo(gx + gw, qy); }
          c.stroke();
        }
        // 檯面（往外凸一點）和檯面上的杯盤
        poly(c, [[x0 + 0.55, y1, z0], [x1 - 0.55, y1, z0], [x1 - 0.55, y1 + 0.32, z0], [x0 + 0.55, y1 + 0.32, z0]], on ? '#a06a3a' : '#2c2019');
        poly(c, [[x0 + 0.55, y1 + 0.32, z0], [x1 - 0.55, y1 + 0.32, z0], [x1 - 0.55, y1 + 0.32, z0 - 0.14], [x0 + 0.55, y1 + 0.32, z0 - 0.14]], on ? '#6a4226' : '#1e1612');
        if (on) {
          c.fillStyle = 'rgba(255,232,180,0.85)'; c.fillRect(PX(x0 + 0.55, y1 + 0.32), PY(y1 + 0.32, z0) - 0.5, (r.w - 1.1) * s, 1);
          c.fillStyle = 'rgba(96,50,20,0.9)';
          for (var m = 0; m < Math.round(r.w) + 1; m++) { var ix = x0 + 1.0 + (r.w - 2.0) * m / Math.max(1, Math.round(r.w)); c.fillRect(PX(ix, y1 + 0.16) - 0.08 * s, PY(y1 + 0.16, z0 + 0.26), 0.16 * s, 0.26 * KZ * s); }
          c.save(); c.globalCompositeOperation = 'lighter';         // 窗口的光往外暈開
          var hg = c.createRadialGradient(gx + gw / 2, (gt + gb) / 2, 0, gx + gw / 2, (gt + gb) / 2, gw * 0.8);
          hg.addColorStop(0, rgb(WARM, 0.26)); hg.addColorStop(1, rgb(WARM, 0));
          c.fillStyle = hg; c.fillRect(gx - gw * 0.35, gt - (gb - gt) * 2, gw * 1.7, (gb - gt) * 5.2); c.restore();
        }
      } else {
        poly(c, [[x0, y1, 0], [x1, y1, 0], [x1, y1, Hw], [x0, y1, Hw]], vgrad(c, wallTop, base, ['#33241a', '#20160f']));
        planks(c, [[x0, y1, 0], [x1, y1, 0], [x1, y1, Hw]], Math.round(r.w * 2), 0.26);
        c.fillStyle = 'rgba(196,212,244,0.22)'; c.fillRect(wx - 0.15 * s, base - 0.06 * s, ww + 0.3 * s, 0.2 * s);    // 牆腳的積雪
      }
      // 屋頂：北側（朝後）較暗，南側（朝鏡頭）較亮；朝走道那一側被自己的燈照暖
      var eN = [x0 - ov, y0 - nOv, eaveZ], eN2 = [x1 + ov, y0 - nOv, eaveZ], rd = [x0 - ov, ym, Hr], rd2 = [x1 + ov, ym, Hr], eS = [x0 - ov, y1 + ov, eaveZ], eS2 = [x1 + ov, y1 + ov, eaveZ];
      if (!front && on) {                           // 南排：屋簷後面透出來的光
        c.save(); c.globalCompositeOperation = 'lighter';
        var hx0 = PX(x0, y0), hy = PY(y0, eaveZ), hg2 = c.createLinearGradient(0, hy - 1.3 * s, 0, hy + 0.2 * s);
        hg2.addColorStop(0, rgb(WARM, 0)); hg2.addColorStop(1, rgb(WARM, 0.3));
        c.fillStyle = hg2; c.fillRect(hx0 - 0.4 * s, hy - 1.3 * s, ww + 0.8 * s, 1.5 * s); c.restore();
      }
      snowFace(c, [eN, eN2, rd2, rd], false, !front && on ? 0.55 : 0);
      snowFace(c, [rd, rd2, eS2, eS], true, front && on ? 0.16 : 0);
      c.strokeStyle = 'rgba(40,56,96,0.22)'; c.lineWidth = 1;                                    // 屋面上順著屋脊的幾道淺痕，看得出是斜面
      [0.36, 0.68].forEach(function (t) {
        line3(c, [x0 - ov, ym + (y1 + ov - ym) * t, Hr + (eaveZ - Hr) * t], [x1 + ov, ym + (y1 + ov - ym) * t, Hr + (eaveZ - Hr) * t]);
      });
      // 雪的厚度：屋簷邊和東側的斜邊
      c.strokeStyle = 'rgba(232,240,255,0.92)'; c.lineWidth = Math.max(1.2, 0.13 * s); c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(PX(eS[0], eS[1]), PY(eS[1], eS[2])); c.lineTo(PX(eS2[0], eS2[1]), PY(eS2[1], eS2[2])); c.lineTo(PX(rd2[0], rd2[1]), PY(rd2[1], rd2[2])); c.lineTo(PX(eN2[0], eN2[1]), PY(eN2[1], eN2[2])); c.stroke();
      c.strokeStyle = 'rgba(244,248,255,0.8)'; c.lineWidth = Math.max(1, 0.09 * s); line3(c, rd, rd2);
      c.strokeStyle = 'rgba(30,22,16,0.9)'; c.lineWidth = Math.max(1, 0.1 * s);                    // 屋簷下的木邊
      c.beginPath(); c.moveTo(PX(eS[0], eS[1]), PY(eS[1], eS[2]) + 0.12 * s); c.lineTo(PX(eS2[0], eS2[1]), PY(eS2[1], eS2[2]) + 0.12 * s); c.stroke();
      // 煙囪（屋脊後面，有雪帽）
      var cx0 = x0 + r.w * 0.16, cx1 = cx0 + 0.72, cy0 = ym - 1.3, cy1 = ym - 0.62, cz0 = Hr - 0.55, cz1 = Hr + 0.5;
      poly(c, [[cx1, cy1, cz0], [cx1, cy0, cz0], [cx1, cy0, cz1], [cx1, cy1, cz1]], '#1a120e');
      poly(c, [[cx0, cy1, cz0], [cx1, cy1, cz0], [cx1, cy1, cz1], [cx0, cy1, cz1]], vgrad(c, PY(cy1, cz1), PY(cy1, cz0), ['#4a3324', '#33231a']));
      poly(c, [[cx0 - 0.09, cy1 + 0.09, cz1], [cx1 + 0.09, cy1 + 0.09, cz1], [cx1 + 0.09, cy0 - 0.09, cz1], [cx0 - 0.09, cy0 - 0.09, cz1]], 'rgba(222,232,252,0.96)');
      // 布邊、屋簷的一排小燈、招牌
      var nb = Math.max(4, Math.round(r.w / (compact ? 1.5 : 0.95))), b;
      if (front) {
        valance(c, x0 - ov, x1 + ov, y1 + ov, eaveZ - 0.1, 0.42, stripe, on ? 0.96 : 0.32);
        if (!compact) drawGarland(c, x0 - ov, x1 + ov, y1 + ov, eaveZ - 0.02, Math.max(3, Math.round(r.w / 1.9)));
        for (b = 0; b <= nb; b++) bulb(c, PX(x0 - ov + (r.w + 2 * ov) * b / nb, y1 + ov), PY(y1 + ov, eaveZ - 0.06), on, 0.72);
        drawSign(c, PX((x0 + x1) / 2, y1 + ov), PY(y1 + ov, eaveZ) - Math.max(3, 0.34 * s), sl, false);
      } else {
        for (b = 0; b <= nb; b++) bulb(c, PX(x0 + r.w * b / nb, y0), PY(y0, eaveZ + 0.02), on, 0.72);
        var sg = drawSign(c, wx + ww / 2, base - (base - wallTop) * 0.2, sl, true);
        c.save(); c.globalCompositeOperation = 'lighter';         // 招牌上方一盞小燈
        var lg = c.createRadialGradient(sg.x + sg.w / 2, sg.y - 2, 0, sg.x + sg.w / 2, sg.y - 2, sg.w * 0.75);
        lg.addColorStop(0, rgb(WARM, 0.3)); lg.addColorStop(1, rgb(WARM, 0));
        c.fillStyle = lg; c.fillRect(sg.x - sg.w * 0.4, sg.y - sg.h, sg.w * 1.8, sg.h * 3.2); c.restore();
        bulb(c, sg.x + sg.w / 2, sg.y - 3, true, 0.9);
        if (!compact) {                               // 背牆上的花環
          var wr = Math.max(3, 0.34 * s);
          if (sg.x - wr * 2.4 > wx + wr) drawWreath(c, sg.x - wr * 2.1, sg.y + sg.h / 2, wr);
          if (sg.x + sg.w + wr * 2.4 < wx + ww - wr) drawWreath(c, sg.x + sg.w + wr * 2.1, sg.y + sg.h / 2, wr);
        }
      }
    }

    /* ---------- 兩張離屏畫布 ---------- */
    function buildStatic(now) {
      var stalls = {};
      if (now && now.stalls) now.stalls.forEach(function (st) { stalls[st.slot] = st; });
      glow = makeGlow();
      // 光源（世界座標）：遊客的明暗、影子和地上的光暈都用這一份
      lights = [];
      world.slots.forEach(function (sl) {
        if (!isLit(stalls[sl.id])) return;
        var north = sl.facing === 'south', fy = north ? sl.rect.y + sl.rect.h : sl.rect.y;
        lights.push({ x: sl.rect.x + sl.rect.w / 2, y: fy + (north ? 0.4 : -0.4), py: fy + (north ? 2.6 : -2.6), r: 9.5, i: 1, a: 0.6, st: 1.25 });
      });
      lamps.forEach(function (p) { if (lampVisible(p)) lights.push({ x: p.x, y: p.y, py: p.y + (p.north ? 1.1 : -1.1), r: 5.6, i: 0.5, a: 0.3, st: 1 }); });
      if (tree && !compact) lights.push({ x: tree.x, y: tree.y + 2, py: tree.y, r: 10, i: 0.5, a: 0, st: 1 });

      var c = bctx;
      screenTransform(c); c.clearRect(0, 0, cssW, cssH);
      drawGround(c); screenTransform(c);
      drawFireLaneBase(c); screenTransform(c);
      lights.forEach(function (L) { if (L.a > 0) pool(c, L.x, L.py, L.r, WARM, L.a, L.st); });
      screenTransform(c);
      // 遠處的小屋、後方的木欄、小冷杉
      drawBackdrop(c);
      drawBackFence(c);
      var rnd = rng(77), fx;
      for (fx = 2; fx < (compact ? fireRight : W); fx += 5.5 + rnd() * 4) {
        var fy = 1.6 + rnd() * 2.2, inFire = (world.fire_lanes || []).some(function (f) { return fx > f.rect.x - 1.5 && fx < f.rect.x + f.rect.w + 1.5; });
        if (inFire || (tree && Math.abs(fx - tree.x) < 6)) continue;
        drawFir(c, fx, fy, 2.6 + rnd() * 1.6, 100 + Math.round(fx * 7));
      }
      Object.keys(stallInfo).forEach(function (slotId) {
        var info = stallInfo[slotId], sl = slotById(slotId); if (!sl || !info.lane || sl.facing !== 'south') return;
        var ln = sl.lanes[info.lane]; if (ln && ln.path && ln.path.length > 1) drawRope(c, sl, ln.path);
      });
      drawTree(c);
      if (hasPlaza && !compact) for (var tx = fireRight + 6.4; tx < W - 3; tx += 7.4) drawBarrel(c, tx, aisleTop - 1.7);
      world.entrances.forEach(function (e) {
        var n = nodeById(e.node); if (!n || (compact && n.x > fireRight + 3)) return;
        drawSignpost(c, n.x <= W / 2 ? n.x + 1.2 : n.x - 1.2, aisleTop - 1.3, e.name);
      });
      northSlots.slice().sort(function (a, b) { return a.rect.x - b.rect.x; }).forEach(function (sl) {
        drawHut(c, sl, stalls[sl.id]);
        drawCrates(c, sl.rect.x + sl.rect.w + 0.5, sl.rect.y + sl.rect.h - 0.6);
      });
      if (northSlots.length) { var w0 = northSlots.reduce(function (m, sl) { return Math.min(m, sl.rect.x); }, Infinity); if (w0 > 4.5) drawSnowman(c, w0 - 3.6, aisleTop - 3.4); }
      lamps.forEach(function (p) { if (p.north && lampVisible(p)) drawLamp(c, p); });
      drawStringLights(c, true);

      c = fctx;
      screenTransform(c); c.clearRect(0, 0, cssW, cssH);
      Object.keys(stallInfo).forEach(function (slotId) {
        var info = stallInfo[slotId], sl = slotById(slotId); if (!sl || !info.lane || sl.facing === 'south') return;
        var ln = sl.lanes[info.lane]; if (ln && ln.path && ln.path.length > 1) drawRope(c, sl, ln.path);
      });
      southSlots.slice().sort(function (a, b) { return a.rect.x - b.rect.x; }).forEach(function (sl) { drawHut(c, sl, stalls[sl.id]); });
      lamps.forEach(function (p) { if (!p.north && lampVisible(p)) drawLamp(c, p); });
      drawStringLights(c, false);
      drawCrossLights(c);
      var rnd2 = rng(91);
      for (fx = 3; fx < (compact ? fireRight : W); fx += 9 + rnd2() * 6) {          // 前景的小冷杉
        var covered = southSlots.some(function (sl) { return fx > sl.rect.x - 1.6 && fx < sl.rect.x + sl.rect.w + 2.4; });
        if (!covered) drawFir(c, fx, H - 3.4 + rnd2() * 1.2, 2.4 + rnd2() * 1.2, 300 + Math.round(fx * 5));
      }
      screenTransform(c);
      var vg = c.createRadialGradient(cssW / 2, cssH * 0.5, Math.min(cssW, cssH) * 0.42, cssW / 2, cssH * 0.5, Math.max(cssW, cssH) * 0.74);   // 四周壓暗
      vg.addColorStop(0, 'rgba(4,6,13,0)'); vg.addColorStop(1, 'rgba(4,6,13,0.62)');
      c.fillStyle = vg; c.fillRect(0, 0, cssW, cssH);
      staticDirty = false; stats.bakes++;
    }
    function signature(now) {
      if (!now || !now.stalls) return '';
      return now.stalls.map(function (st) { return st.slot + (isLit(st) ? 'L' : 'd') + (st.suspended ? 'S' : '') + (st.second_window ? '2' : ''); }).join(',');
    }

    /* ---------- 遊客的小圖（顏色 8 種 × 明暗 4 階 × 大人／小孩） ---------- */
    function buildSprites() {
      var out = { adult: [], child: [] };
      function one(hM, coat, lvl) {
        var hpx = hM * KZ * s, bw = Math.max(2.4, (hM > 1.4 ? 0.46 : 0.36) * s), head = Math.max(1.15, bw * 0.36);
        var w = Math.ceil(bw + 4), h = Math.ceil(hpx + 4);
        var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
        var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
        var cx = w / 2, feet = h - 1.5, shoulder = feet - hpx + head * 2.0;
        var body = litc(coat, lvl), legs = litc(mixc(coat, [26, 28, 40], 0.62), lvl), skin = litc([208, 162, 130], lvl);
        c.fillStyle = rgb(legs); c.fillRect(cx - bw * 0.3, feet - hpx * 0.34, bw * 0.6, hpx * 0.34);
        c.fillStyle = rgb(body); c.beginPath();
        var top = shoulder, bot = feet - hpx * 0.28, rad = bw * 0.42;
        c.moveTo(cx - bw / 2, bot); c.lineTo(cx - bw / 2, top + rad); c.quadraticCurveTo(cx - bw / 2, top, cx - bw / 2 + rad, top);
        c.lineTo(cx + bw / 2 - rad, top); c.quadraticCurveTo(cx + bw / 2, top, cx + bw / 2, top + rad); c.lineTo(cx + bw / 2, bot); c.closePath(); c.fill();
        if (bw > 4) { c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(cx + bw * 0.18, top + rad * 0.6, bw * 0.32, bot - top - rad * 0.6); }          // 背光的一側
        if (lvl >= 2 && bw > 4) { c.fillStyle = 'rgba(255,226,172,' + (lvl === 3 ? 0.34 : 0.18) + ')'; c.fillRect(cx - bw / 2, top + rad * 0.5, Math.max(1, bw * 0.2), bot - top - rad * 0.5); }
        c.fillStyle = rgb(skin); c.beginPath(); c.arc(cx, shoulder - head * 0.72, head, 0, Math.PI * 2); c.fill();
        c.fillStyle = rgb(litc(mixc(coat, [240, 232, 214], 0.2), Math.max(0, lvl - 1))); c.beginPath(); c.arc(cx, shoulder - head * 0.86, head * 1.04, Math.PI, 0); c.closePath(); c.fill();   // 毛帽
        return { cv: cv, w: w, h: h, ax: w / 2, ay: feet };
      }
      for (var ci = 0; ci < COATS.length; ci++) { out.adult.push([]); out.child.push([]); for (var l = 0; l < 4; l++) { out.adult[ci].push(one(PERSON_H, COATS[ci], l)); out.child[ci].push(one(CHILD_H, COATS[(ci + 3) % COATS.length], l)); } }
      return out;
    }

    /* ---------- 每一幀 ---------- */
    function drawDensity(c, now) {
      if (!now || !now.segments) return;
      var fp = Math.max(9.5, labelPx() - 2);
      now.segments.forEach(function (sg) {
        var g = segById(sg.id); if (!g) return;
        var r = g.rect, a = Math.max(0, Math.min(1, (sg.density_pct - 55) / 75)) * 0.42;
        if (a > 0.004) {
          c.save(); groundTransform(c);
          var gr = c.createLinearGradient(0, r.y, 0, r.y + r.h);
          gr.addColorStop(0, rgb(CRIMSON, a * 0.7)); gr.addColorStop(0.5, rgb(CRIMSON, a)); gr.addColorStop(1, rgb(CRIMSON, a * 0.7));
          c.fillStyle = gr; c.fillRect(r.x, r.y, r.w, r.h); c.restore();
        }
        var over = sg.density_pct > 100, lx = PX(r.x + 0.5, r.y + r.h - 0.45), ly = PY(r.y + r.h - 0.45);
        if (lx < -40 || lx > cssW) return;
        c.font = font(fp, over ? 700 : 500, true); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        var txt = sg.id + (over ? '  ' + App.t('market.crowded') + ' ' + sg.density_pct + '%' : (!compact && sg.density_pct >= 60 ? '  ' + sg.density_pct + '%' : ''));
        c.fillStyle = over ? '#ffc8b8' : TEXT_DIM; c.fillText(txt, lx, ly);
      });
    }
    function drawFireBlocked(c, now) {
      if (!now || !now.fire_lanes) return;
      (world.fire_lanes || []).forEach(function (fl) {
        var blocked = now.fire_lanes.some(function (f) { return f.id === fl.id && f.blocked; });
        if (!blocked) return;
        var r = fl.rect, y0 = Math.max(r.y, 0.6);
        c.save(); groundTransform(c);
        c.fillStyle = rgb(CRIMSON, 0.34); c.fillRect(r.x, y0, r.w, r.y + r.h - y0);
        c.strokeStyle = rgb(CRIMSON, 0.95); c.lineWidth = 0.16; c.strokeRect(r.x, y0, r.w, r.y + r.h - y0); c.restore();
        c.font = font(labelPx(), 700); c.textAlign = 'left'; c.textBaseline = 'middle';
        textOutlined(c, App.t('market.fireBlocked'), PX(r.x + r.w + 0.6, r.y + r.h - 3), PY(r.y + r.h - 3, 1.2), '#ffc8b8');
      });
    }
    function buildIdMap(prev) {
      if (!prev || prev.ver === idMapVer) return;
      var v = prev.visitors, maxId = 0, i;
      for (i = 0; i < v.n; i++) if (v.id[i] > maxId) maxId = v.id[i];
      if (idMap.length <= maxId) idMap = new Int32Array(Math.max(maxId + 1, idMap.length * 2, 256));
      idMap.fill(-1);
      for (i = 0; i < v.n; i++) idMap[v.id[i]] = i;
      idMapVer = prev.ver;
    }
    var FAMILY = -1, COUPLE = -1;
    (function () {
      var vt = (window.MarketSim && window.MarketSim.VISITORS && window.MarketSim.VISITORS.types) || [];
      vt.forEach(function (t, i) { if (t.id === 'family') FAMILY = i; if (t.id === 'couple') COUPLE = i; });
    })();
    function drawVisitors(c, prev, now, alpha) {
      if (!now || !now.visitors) return;
      var v = now.visitors, n = v.n, interp = prev && prev !== now && alpha < 1, p = interp ? prev.visitors : null, i, j, k;
      if (interp) buildIdMap(prev);
      if (order.length < n) {
        var cap = Math.max(n, order.length * 2, 256);
        order = new Int32Array(cap); px = new Float32Array(cap); py = new Float32Array(cap); lv = new Uint8Array(cap);
        shx = new Float32Array(cap); shy = new Float32Array(cap); shk = new Float32Array(cap);
      }
      var nl = lights.length;
      for (i = 0; i < n; i++) {
        var x = v.x[i], y = v.y[i];
        if (interp) { var id = v.id[i]; j = id < idMap.length ? idMap[id] : -1; if (j >= 0) { x = p.x[j] + (x - p.x[j]) * alpha; y = p.y[j] + (y - p.y[j]) * alpha; } }
        x /= 10; y /= 10; px[i] = x; py[i] = y; order[i] = i;
        var L = 0.1, best = 0, bx = 0, by = 1;
        for (k = 0; k < nl; k++) {
          var li = lights[k], dx = x - li.x, dy = y - li.y, d2 = (dx * dx + dy * dy) / (li.r * li.r);
          if (d2 < 1) { var cc = li.i * (1 - d2); L += cc; if (cc > best) { best = cc; var d = Math.sqrt(dx * dx + dy * dy) || 1; bx = dx / d; by = dy / d; } }
        }
        lv[i] = L < 0.26 ? 0 : (L < 0.52 ? 1 : (L < 0.86 ? 2 : 3));
        shx[i] = bx; shy[i] = by; shk[i] = Math.min(1, best);
      }
      var ord = order.subarray(0, n);
      ord.sort(function (a, b) { return py[a] - py[b] || a - b; });
      // 影子：朝背光的方向拉長（一次畫完）
      var bw = Math.max(2.4, 0.46 * s);
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.beginPath();
      for (i = 0; i < n; i++) {
        var k2 = shk[i], len = 0.22 + 0.55 * k2, wxs = px[i] + shx[i] * len, wys = py[i] + shy[i] * len;
        var sx0 = PX(wxs, wys), sy0 = PY(wys);
        if (sx0 < -24 || sx0 > cssW + 24) continue;
        var ang = Math.atan2(shy[i] * KY, shx[i] - shy[i] * SX), rx = bw * (0.78 + 0.9 * k2), ry = bw * 0.34;
        c.moveTo(sx0 + Math.cos(ang) * rx, sy0 + Math.sin(ang) * rx); c.ellipse(sx0, sy0, rx, ry, ang, 0, Math.PI * 2);
      }
      c.fill();
      for (k = 0; k < n; k++) {
        i = ord[k];
        var sx = PX(px[i], py[i]), sy = PY(py[i]);
        if (sx < -24 || sx > cssW + 24) continue;
        var vid = v.id[i], type = v.type ? v.type[i] : 0, coat = vid % COATS.length, sp = sprites.adult[coat][lv[i]];
        if (v.state[i] === 3) c.globalAlpha = 0.72;
        if (type === COUPLE && !compact) {
          var sp2 = sprites.adult[(coat + 2) % COATS.length][lv[i]];
          c.drawImage(sp.cv, sx - sp.ax - bw * 0.52, sy - sp.ay, sp.w, sp.h);
          c.drawImage(sp2.cv, sx - sp2.ax + bw * 0.52, sy - sp2.ay, sp2.w, sp2.h);
        } else {
          c.drawImage(sp.cv, sx - sp.ax, sy - sp.ay, sp.w, sp.h);
          if (type === FAMILY && !compact) { var ch = sprites.child[coat][lv[i]]; c.drawImage(ch.cv, sx - ch.ax + (vid % 2 ? 1 : -1) * bw * 0.95, sy - ch.ay + 0.5, ch.w, ch.h); }
        }
        if (v.state[i] === 3) c.globalAlpha = 1;
      }
    }

    function stallStatus(st) {
      if (!st) return [];
      var out = [];
      if (st.suspended) out.push([App.t('market.status.suspended'), 1]);
      else if (st.tripped) out.push([App.t('market.status.tripped'), 1]);
      else if (!st.open) out.push([App.t('market.status.closed'), 0]);
      var info = stallInfo[st.slot], empty = false;
      if (st.stock_out && st.stock_out.length) empty = true;
      else if (st.stock && info && info.items) empty = info.items.some(function (it) { return st.stock[it] === 0; });
      if (empty) out.push([App.t('market.status.stockout'), 1]);
      if (st.queue_closed) out.push([App.t('market.status.queueClosed'), 0]);
      if (st.second_window) out.push([App.t('market.status.secondWindow'), 0]);
      return out;
    }
    function drawStatus(c, now) {
      if (!now || !now.stalls) return;
      var fp = Math.max(10.5, labelPx() - 0.5);
      now.stalls.forEach(function (st) {
        var sl = slotById(st.slot), stat = stallStatus(st); if (!sl || !stat.length) return;
        var front = sl.facing === 'south', r = sl.rect, ym = r.y + r.h / 2;
        var x = front ? PX(r.x - 0.2, ym) : PX(r.x, r.y + r.h), y = front ? PY(ym, 3.7) - fp * 0.6 : PY(r.y + r.h) + fp * 1.3;
        if (compact) stat = stat.slice(0, 1);
        c.font = font(fp, 700); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        stat.forEach(function (it, i) {
          var txt = it[0] + (i < stat.length - 1 ? '・' : '');
          textOutlined(c, txt, x, y, it[1] ? '#ffc8b8' : '#f6d9a2');
          x += c.measureText(txt).width;
        });
      });
    }
    function stallBox(sl) {                         // 攤位在畫面上的範圍（選取框、點擊用）
      var r = sl.rect, front = sl.facing === 'south', ym = r.y + r.h / 2;
      var top = PY(r.y - 0.3, front ? 2.7 : 2.3), bot = PY(r.y + r.h + (front ? 0.4 : 0));
      var xa = Math.min(PX(r.x - 0.4, r.y + r.h + 0.4), PX(r.x - 0.4, ym)), xb = PX(r.x + r.w + 0.4, r.y - 0.4);
      return { x: xa, y: Math.min(top, PY(ym, front ? 3.7 : 3.15)), w: xb - xa, h: bot - Math.min(top, PY(ym, front ? 3.7 : 3.15)) };
    }
    function drawSelection(c) {
      if (!selected) return;
      var sl = slotById(selected); if (!sl) return;
      var r = sl.rect, pad = 0.55;
      c.save(); groundTransform(c);
      c.strokeStyle = rgb(AMBER, 0.95); c.lineWidth = 0.16; c.setLineDash([0.5, 0.32]);
      c.strokeRect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2); c.restore();
    }

    function draw(prev, now, alpha) {
      last = { prev: prev, now: now, alpha: alpha == null ? 1 : alpha };
      var t0 = performance.now();
      var sig = signature(now);
      if (sig !== lightSig) { lightSig = sig; staticDirty = true; }
      if (staticDirty) buildStatic(now);
      if (!sprites || spriteScale !== s * dpr) { sprites = buildSprites(); spriteScale = s * dpr; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(back, 0, 0);
      screenTransform(ctx);
      drawDensity(ctx, now);
      drawFireBlocked(ctx, now);
      screenTransform(ctx);
      drawVisitors(ctx, prev, now, last.alpha);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(front, 0, 0);
      screenTransform(ctx);
      drawSelection(ctx);
      screenTransform(ctx);
      drawStatus(ctx, now);
      var ms = performance.now() - t0;
      stats.draws++; stats.lastMs = ms; stats.totalMs += ms; if (ms > stats.maxMs) stats.maxMs = ms;
    }
    function redraw() { if (last) draw(last.prev, last.now, last.alpha); else draw(null, null, 1); }

    /* ---------- 查詢 ---------- */
    function nodeById(id) { for (var i = 0; i < world.nodes.length; i++) if (world.nodes[i].id === id) return world.nodes[i]; return null; }
    function segById(id) { for (var i = 0; i < world.segments.length; i++) if (world.segments[i].id === id) return world.segments[i]; return null; }
    function slotById(id) { for (var i = 0; i < world.slots.length; i++) if (world.slots[i].id === id) return world.slots[i]; return null; }
    function hitTest(mx, my) {
      for (var i = 0; i < world.slots.length; i++) {
        var b = stallBox(world.slots[i]);
        if (mx >= b.x - 4 && mx <= b.x + b.w + 4 && my >= b.y - 4 && my <= b.y + b.h + 6) return world.slots[i].id;
      }
      return null;
    }

    /* ---------- 字型、尺寸 ---------- */
    function refreshTheme() { readFonts(); staticDirty = true; redraw(); }
    var ro = null, roPending = false;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () {
        if (roPending) return;
        roPending = true;
        requestAnimationFrame(function () { roPending = false; var w = cssW, h = cssH; resize(); if (w !== cssW || h !== cssH) { redraw(); if (opts.onResize) opts.onResize(); } });
      });
      ro.observe(canvas);
    }
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(function () { staticDirty = true; if (last) redraw(); });
    readFonts();
    resize();

    return {
      draw: draw, redraw: redraw, hitTest: hitTest, refreshTheme: refreshTheme, stats: stats,
      resize: function () { resize(); redraw(); },
      isCompact: function () { return compact; },
      setStalls: function (list) {
        stallInfo = {};
        (list || []).forEach(function (x) { stallInfo[x.slot] = x; });
        staticDirty = true;
      },
      setSelected: function (slot) { selected = slot; },
      destroy: function () { if (ro) ro.disconnect(); }
    };
  }

  App.render = { create: create };
})();
