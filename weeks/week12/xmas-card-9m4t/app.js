/* 2026 雙北聖誕市集・電子立體卡（原本是全台灣，老師 2026-11-26 改成只做雙北）
   資料：data/markets.js 的 window.MARKETS。
   動畫只用 requestAnimationFrame + performance.now（外加 CSS animation 的小燈），可以被假時鐘逐格錄影。
   對外：window.card = { next, prev, go, page, count, busy } */
(() => {
  'use strict';

  // ───────────────────────── 設定 ─────────────────────────

  const BOOK = {
    kicker: '電子立體卡',
    year: '2026',
    title: '雙北聖誕市集',
    sub: '從現在到年底，台北、新北哪裡有聖誕市集？',
    disclaimer: '活動資訊以主辦單位公告為準'
  };

  const N_SEG = 10;           // 翻動的那一頁切成幾條（和 style.css 的 --n 一樣）
  const STAND = 87;           // 紙片立起來的角度
  const BEND = 42;            // 翻頁時紙的彎曲量（度）
  const SH_LEN = 0.36;        // 影子長度（紙片高度的幾倍）
  const SH_SKEW = 24;         // 影子往右斜的角度
  const TIME = { fold: 330, foldGap: 55, flip: 900, rise: 640, riseGap: 120, fade: 240, first: 300 };
  const MOBILE_Q = '(max-width: 760px), (max-aspect-ratio: 1/1)';
  const REDUCED_Q = '(prefers-reduced-motion: reduce)';

  const K = {
    cream: '#f4ead5', snow: '#fbf6ea', wall: '#efe1c2', wall2: '#e0cda8',
    green: '#1f4d3c', green2: '#2f6a4f', green3: '#5a9069',
    wine: '#8a2433', red: '#b8383f', gold: '#d8a23e', gold2: '#f1cf78',
    night: '#1c2f4f', blue: '#2c4d78', blue2: '#44688f', sky: '#7fa3c4',
    wood: '#855633', wood2: '#b88656', plum: '#43283a', ink: '#2a1c22',
    brick: '#a8452f', brick2: '#8e3725', slate: '#364152'
  };

  // ───────────────────────── 小工具 ─────────────────────────

  const $ = (sel, root) => (root || document).querySelector(sel);
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');
  const f = (n) => Math.round(n * 10) / 10;

  const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  const easeIn = (t) => t * t;
  const easeOutBack = (t) => { const c = 1.35; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

  // 固定種子的亂數：同一個 id 每次畫出來都一樣
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

  // ───────────────────────── 日期 ─────────────────────────

  const WD = ['日', '一', '二', '三', '四', '五', '六'];

  function parseDate(s) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const dt = new Date(y, mo - 1, d);            // 只用來算星期
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return { y, m: mo, d, wd: WD[dt.getDay()] };
  }

  function dateHTML(start, end) {
    const a = parseDate(start), b = parseDate(end);
    const one = (o, withYear) => `<span class="one">${withYear ? o.y + '/' : ''}${o.m}/${o.d}<span class="wd">（${o.wd}）</span></span>`;
    if (!a && !b) return esc(String(start || end || '').trim() || '日期尚未公告');
    if (a && b && (a.y !== b.y || a.m !== b.m || a.d !== b.d)) {
      return one(a, false) + '<span class="dash">–</span>' + one(b, b.y !== a.y);
    }
    return one(a || b, false);
  }

  // ───────────────────────── 畫紙片用的 SVG 工具 ─────────────────────────

  function hex(c) { return [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16)); }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  const edgeOf = (c) => mix(c, '#fff8e6', 0.55);

  // 一片色紙：平塗＋邊緣一圈淺色（紙的厚度）＋貼在別片紙上時的小影子
  function pc(d, fill, o) {
    o = o || {};
    const rule = o.evenodd ? ' fill-rule="evenodd"' : '';
    let s = '';
    if (o.sh !== false) s += `<path d="${d}" fill="#170c06" opacity=".24" transform="translate(${o.dx == null ? 1.4 : o.dx} ${o.dy == null ? 2.2 : o.dy})"${rule}/>`;
    s += `<path d="${d}" fill="${fill}"${rule}`;
    if (o.edge !== false) s += ` stroke="${o.edgeColor || edgeOf(fill)}" stroke-width="${o.sw || 2}" stroke-linejoin="round" paint-order="stroke"`;
    return s + '/>';
  }
  const ln = (d, color, w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  function R(x, y, w, h, r) {
    if (!r) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
    return `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${f(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${f(-(w - 2 * r))}a${r} ${r} 0 0 1 ${-r} ${-r}v${f(-(h - 2 * r))}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
  }
  const C = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
  const poly = (pts) => 'M' + pts.map((p) => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
  function star(cx, cy, ro, ri, n, rot) {
    const p = [];
    for (let i = 0; i < n * 2; i++) {
      const a = ((rot == null ? -90 : rot) + i * 180 / n) * Math.PI / 180;
      const rr = i % 2 ? ri : ro;
      p.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
    }
    return poly(p);
  }
  const archD = (x, y, w, h) => `M${f(x)} ${f(y)}v${f(-(h - w / 2))}a${f(w / 2)} ${f(w / 2)} 0 0 1 ${f(w)} 0v${f(h - w / 2)}Z`;   // 圓拱窗（x,y 是左下角）
  const quad = (p0, p1, p2, t) => [(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]];

  // 松樹剪影（三層）
  function pineD(cx, base, w, h) {
    const top = base - h, th = h * 0.86, n = 3, right = [], left = [];
    for (let i = 1; i <= n; i++) {
      const yy = top + th * i / n, hw = (w / 2) * (0.42 + 0.58 * i / n);
      right.push([cx + hw, yy]); left.unshift([cx - hw, yy]);
      if (i < n) { right.push([cx + hw * 0.5, yy]); left.unshift([cx - hw * 0.5, yy]); }
    }
    const tw = Math.max(3, w * 0.07);
    return poly([[cx, top]].concat(right, [[cx + tw, top + th], [cx + tw, base], [cx - tw, base], [cx - tw, top + th]], left));
  }
  function pine(cx, base, w, h, fill, snow, o) {
    let s = pc(pineD(cx, base, w, h), fill, o);
    if (snow) s += pc(poly([[cx, base - h - 1], [cx + w * 0.15, base - h + h * 0.2], [cx + w * 0.04, base - h + h * 0.16], [cx - w * 0.05, base - h + h * 0.21], [cx - w * 0.15, base - h + h * 0.19]]), K.snow, { sh: false });
    return s;
  }

  // 禮物盒（x 是左邊，y 是底）
  function gift(x, y, w, h, col, rib) {
    const cx = x + w / 2, top = y - h;
    return pc(R(x, top, w, h, 2), col)
      + pc(R(cx - 3.5, top, 7, h), rib, { sh: false, edge: false })
      + pc(R(x, top + h * 0.42, w, 6), rib, { sh: false, edge: false })
      + pc(`M${f(cx)} ${f(top)}q-13 -15 -15 -3q2 9 15 3q13 6 15 -3q-2 -12 -15 3Z`, rib, { sh: false });
  }

  // 人影（x 是中心，y 是腳底，hgt 是身高）
  function person(x, y, hgt, coat, acc) {
    const s = hgt / 92;
    return pc(R(x - 6.5 * s, y - 24 * s, 5.5 * s, 24 * s) + R(x + 1 * s, y - 24 * s, 5.5 * s, 24 * s), K.ink, { sh: false, edge: false })
      + pc(`M${f(x - 14 * s)} ${f(y - 19 * s)}Q${f(x - 16 * s)} ${f(y - 54 * s)} ${f(x - 9 * s)} ${f(y - 68 * s)}L${f(x + 9 * s)} ${f(y - 68 * s)}Q${f(x + 16 * s)} ${f(y - 54 * s)} ${f(x + 14 * s)} ${f(y - 19 * s)}Z`, coat)
      + pc(R(x - 9.5 * s, y - 71 * s, 19 * s, 6.5 * s, 2), acc, { sh: false })
      + pc(C(x, y - 79 * s, 8.6 * s), K.ink, { sh: false })
      + pc(`M${f(x - 9 * s)} ${f(y - 81 * s)}a${f(9 * s)} ${f(9.5 * s)} 0 0 1 ${f(18 * s)} 0Z`, acc, { sh: false })
      + pc(C(x, y - 91.5 * s, 3.4 * s), K.cream, { sh: false, edge: false });
  }

  // 城市天際線
  function skyline(r, w, h, hMin, hMax, wMin, wMax) {
    const b = [];
    let x = 0;
    while (x < w - 0.5) {
      let bw = wMin + r() * (wMax - wMin);
      if (w - (x + bw) < wMin) bw = w - x;
      b.push({ x, w: bw, h: hMin + r() * (hMax - hMin), roof: r() });
      x += bw;
    }
    let d = `M0 ${h}`;
    b.forEach((o) => {
      const top = h - o.h, x0 = o.x, x1 = o.x + o.w;
      if (o.roof < 0.22 && o.w > 32) d += `L${f(x0)} ${f(top + 13)}L${f(x0 + o.w * 0.22)} ${f(top + 13)}L${f(x0 + o.w * 0.22)} ${f(top)}L${f(x1 - o.w * 0.22)} ${f(top)}L${f(x1 - o.w * 0.22)} ${f(top + 13)}L${f(x1)} ${f(top + 13)}`;
      else if (o.roof < 0.4) { const m = (x0 + x1) / 2; d += `L${f(x0)} ${f(top)}L${f(m - 1.6)} ${f(top)}L${f(m - 1.6)} ${f(top - 17)}L${f(m + 1.6)} ${f(top - 17)}L${f(m + 1.6)} ${f(top)}L${f(x1)} ${f(top)}`; }
      else if (o.roof < 0.52) d += `L${f(x0)} ${f(top + 11)}L${f(x1)} ${f(top)}`;
      else d += `L${f(x0)} ${f(top)}L${f(x1)} ${f(top)}`;
    });
    return { d: d + `L${w} ${h}Z`, b };
  }

  // 一棵大聖誕樹（設計尺寸 300×350）
  function treeArt(r) {
    const w = 300, h = 350, cx = 150, lights = [];
    let s = pc(R(cx - 13, 296, 26, 34), K.wood)
      + pc(poly([[cx - 34, 322], [cx + 34, 322], [cx + 27, 350], [cx - 27, 350]]), K.wine)
      + pc(R(cx - 37, 317, 74, 9, 3), K.red, { sh: false });
    const tiers = [[38, 128, 60], [88, 188, 86], [142, 250, 112], [200, 310, 138]];
    const deco = pick(r, [[K.red, K.gold2, K.cream], [K.gold2, K.cream, K.red], [K.wine, K.gold, K.sky]]);
    for (let k = 3; k >= 0; k--) {
      const top = tiers[k][0], bot = tiers[k][1], hw = tiers[k][2], n = 4 + k, st = 2 * hw / n;
      let d = `M${cx} ${top}L${cx + hw} ${bot}`;
      for (let i = 0; i < n; i++) d += `a${f(st / 2)} ${f(st * 0.34)} 0 0 1 ${f(-st)} 0`;
      s += pc(d + 'Z', k % 2 ? K.green2 : K.green, { dy: 3.4 });
      const gy = top + (bot - top) * 0.6, ghw = hw * 0.6 * 0.9;
      s += ln(`M${f(cx - ghw)} ${f(gy + 5)}Q${cx} ${f(gy + 21)} ${f(cx + ghw)} ${f(gy - 7)}`, K.cream, 3.2);
      const nb = k > 1 ? 3 : 2;
      for (let i = 0; i < nb; i++) {
        const t = (i + 0.5 + (r() - 0.5) * 0.4) / nb;
        const yy = top + (bot - top) * (0.8 + r() * 0.1);
        const half = hw * ((yy - top) / (bot - top)) * 0.78;
        s += pc(C(cx - half + 2 * half * t, yy, 6.6), deco[(i + k) % 3], { dx: 0.8, dy: 1.3 });
      }
      for (let i = 1; i < n; i++) if (r() < 0.45) lights.push({ x: cx + hw - st * i, y: bot + 1, s: 15 });
    }
    s += pc(star(cx, 30, 24, 10.5, 5), K.gold2);
    lights.push({ x: cx, y: 30, s: 34 });
    return { vw: w, vh: h, art: s, lights };
  }

  // 夜空拱形背板（設計尺寸 500×300）
  function skyArt(r) {
    const w = 500, h = 300, lights = [];
    let s = pc(`M0 ${h}V150Q0 0 250 0Q500 0 500 150V${h}Z`, K.night, { sh: false });
    const mx = r() < 0.5 ? 118 + r() * 30 : 352 + r() * 30, my = 84 + r() * 16;
    s += pc(C(mx, my, 27), K.gold2, { sh: false }) + pc(C(mx + 12, my - 7, 23), K.night, { sh: false, edge: false });
    let placed = 0, guard = 0;
    while (placed < 17 && guard++ < 200) {
      const x = 30 + r() * 440, y = 22 + r() * 190;
      const dx = (x - 250) / 236, dy = Math.min(0, y - 150) / 136;
      if (dx * dx + dy * dy > 0.86) continue;
      if (Math.abs(x - mx) < 44 && Math.abs(y - my) < 40) continue;
      const big = placed % 3 === 0;
      s += big ? pc(star(x, y, 7 + r() * 3, 2.4, 4), K.cream, { sh: false, edge: false }) : pc(C(x, y, 1.6 + r() * 1.3), K.cream, { sh: false, edge: false });
      if (big && lights.length < 4) lights.push({ x, y, s: 22 });
      placed++;
    }
    s += pc(`M0 ${h}V252Q120 196 250 236T500 220V${h}Z`, K.blue, { sh: false });
    s += pc(`M0 ${h}V262Q70 232 150 250T300 252T420 240T500 258V${h}Z`, mix(K.night, '#05070d', 0.3), { dy: -1.5 });
    return { vw: w, vh: h, art: s, lights };
  }

  // 最前面的一小排（雪堆和小樹），可以放在任何場景最前面
  function snowBank(r, w, h) {
    let s = '';
    const n = 3 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const cx = 40 + (w - 80) * (i + 0.5 + (r() - 0.5) * 0.5) / n;
      s += pine(cx, h - 6, 38 + r() * 14, 46 + r() * 22, i % 2 ? K.green : K.green2, true, { dx: 0.8, dy: 1.2 });
    }
    s += pc(`M0 ${h}V${h - 15}Q${f(w * 0.12)} ${h - 27} ${f(w * 0.25)} ${h - 16}T${f(w * 0.5)} ${h - 17}T${f(w * 0.75)} ${h - 15}T${w} ${h - 18}V${h}Z`, K.snow, { sh: false });
    return s;
  }

  // ───────────────────────── 場景樣板（tree／market／church／harbor／station，外加封面） ─────────────────────────
  // 每層紙片：x、w、h 是在書頁上的位置和大小（設計稿單位），b 是底邊離頁面上緣多遠；
  // vw、vh 是那片紙自己的畫布大小；lights 是會慢慢閃的小燈。

  const SCENES = {

    // 遠景城市剪影＋一棵大聖誕樹＋前景禮物和人影
    tree(r) {
      const layers = [];
      {
        const w = 530, h = 240;
        const back = skyline(r, w, h, 96, 176, 26, 46);
        let s = pc(back.d, K.blue2, { sh: false });
        const tx = 110 + r() * 300;
        s += pc(poly([[tx - 17, h], [tx - 17, 74], [tx - 11, 74], [tx - 11, 50], [tx - 5, 50], [tx - 5, 28], [tx, 6], [tx + 5, 28], [tx + 5, 50], [tx + 11, 50], [tx + 11, 74], [tx + 17, 74], [tx + 17, h]]), K.blue2, { sh: false });
        const front = skyline(r, w, h, 46, 120, 30, 60);
        s += pc(front.d, K.night, { dy: 3 });
        front.b.forEach((b) => {
          for (let yy = h - b.h + 18; yy < h - 12; yy += 13) for (let xx = b.x + 7; xx < b.x + b.w - 9; xx += 10) {
            if (r() < 0.3) s += `<rect x="${f(xx)}" y="${f(yy)}" width="4.6" height="6.2" fill="${K.gold2}"/>`;
          }
        });
        layers.push({ x: 25, b: 150, w, h, vw: w, vh: h, art: s, lights: [] });
      }
      {
        const t = treeArt(r);
        layers.push({ x: 140, b: 345, w: 300, h: 350, vw: t.vw, vh: t.vh, art: t.art, lights: t.lights });
      }
      {
        const w = 530, h = 150;
        let s = '';
        const cols = [[K.red, K.gold2], [K.green2, K.cream], [K.gold, K.wine], [K.blue2, K.cream], [K.wine, K.gold2]];
        const o = Math.floor(r() * 5);
        s += gift(24, h - 12, 52, 46, cols[o % 5][0], cols[o % 5][1]);
        s += gift(84, h - 12, 38, 30, cols[(o + 1) % 5][0], cols[(o + 1) % 5][1]);
        s += gift(48, h - 58, 34, 26, cols[(o + 2) % 5][0], cols[(o + 2) % 5][1]);
        s += gift(430, h - 12, 46, 38, cols[(o + 3) % 5][0], cols[(o + 3) % 5][1]);
        s += gift(482, h - 12, 32, 54, cols[(o + 4) % 5][0], cols[(o + 4) % 5][1]);
        const coats = [K.plum, K.night, K.wine, K.green];
        const px = 168 + r() * 26;
        s += person(px, h - 10, 92, coats[o % 4], K.gold2) + person(px + 30, h - 10, 60, coats[(o + 2) % 4], K.red);
        const qx = 352 + r() * 30;
        s += person(qx, h - 10, 88, coats[(o + 1) % 4], K.cream);
        if (r() < 0.6) s += person(qx + 32, h - 10, 94, coats[(o + 3) % 4], K.red);
        s += pc(`M0 ${h}V${h - 13}Q60 ${h - 24} 132 ${h - 14}T265 ${h - 13}T398 ${h - 16}T${w} ${h - 12}V${h}Z`, K.snow, { sh: false });
        layers.push({ x: 25, b: 498, w, h, vw: w, vh: h, art: s, lights: [] });
      }
      layers.push({ x: 8, b: 594, w: 564, h: 80, vw: 564, vh: 80, art: snowBank(r, 564, 80), lights: [] });
      return { layers, ground: 'plaza' };
    },

    // 遠景樹林＋中景一排尖頂木屋攤位＋前景掛燈串
    market(r) {
      const layers = [];
      {
        const w = 536, h = 250;
        const mx = 110 + r() * 320;
        let s = pc(C(mx, 84, 48), K.cream, { sh: false });
        for (let i = 0; i < 9; i++) s += pine(20 + i * 62 + (r() - 0.5) * 18, h, 80 + r() * 22, 150 + r() * 84, K.green, false, { sh: false });
        for (let i = 0; i < 8; i++) s += pine(50 + i * 62 + (r() - 0.5) * 20, h, 62 + r() * 18, 92 + r() * 58, K.green2, true, { dy: 3 });
        s += pc(R(0, h - 9, w, 9), K.green, { sh: false });
        layers.push({ x: 22, b: 140, w, h, vw: w, vh: h, art: s, lights: [] });
      }
      {
        const w = 524, h = 236, bt = 112;
        const roofs = [K.wine, K.green, K.blue], o = Math.floor(r() * 3);
        let s = '';
        const lights = [];
        for (let i = 0; i < 3; i++) {
          const x = 8 + i * 176, sw = 156, cx = x + sw / 2, apex = 18 + r() * 26, roof = roofs[(i + o) % 3], bx = x + 12, bw = sw - 24;
          s += pc(R(bx, bt, bw, h - bt), K.wood2);
          for (let j = 1; j < 5; j++) s += ln(`M${f(bx + bw * j / 5)} ${bt + 82}V${h - 4}`, mix(K.wood2, '#3a2010', 0.4), 1.3);
          s += pc(R(bx + 10, bt + 22, bw - 20, 46, 2), K.gold2, { sh: false, edgeColor: mix(K.wood, '#000000', 0.25) });
          const goods = [K.red, K.green2, K.wine, K.cream, K.blue2];
          for (let j = 0; j < 5; j++) { const gh = 11 + r() * 13; s += pc(R(bx + 17 + j * (bw - 44) / 4, bt + 68 - gh, 10, gh, 2), pick(r, goods), { sh: false, edge: false }); }
          s += pc(R(bx - 5, bt + 66, bw + 10, 10, 2), K.wood);
          const n = 6, aw = (bw + 12) / n;
          for (let j = 0; j < n; j++) s += pc(`M${f(bx - 6 + j * aw)} ${bt + 4}h${f(aw)}v9a${f(aw / 2)} ${f(aw / 2)} 0 0 1 ${f(-aw)} 0Z`, j % 2 ? K.cream : roof, { sh: false });
          s += pc(poly([[x - 4, bt + 8], [cx, apex], [x + sw + 4, bt + 8]]), roof, { dy: 3 });
          s += pc(poly([[x - 9, bt + 9], [cx, apex - 6], [x + sw + 9, bt + 9], [x + sw - 7, bt + 9], [cx, apex + 9], [x + 7, bt + 9]]), K.snow, { sh: false });
          const sy = apex + (bt - apex) * 0.63;
          s += pc(C(cx, sy, 12.5), K.cream, { dx: 0.8, dy: 1.3 }) + pc(star(cx, sy, 8.4, 3.5, 5), K.gold, { sh: false, edge: false });
          lights.push({ x: cx, y: bt + 44, s: 46 });
        }
        s += pc(R(0, h - 8, w, 8), K.snow, { sh: false });
        layers.push({ x: 28, b: 325, w, h, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 540, h = 330, lights = [];
        let s = pc(R(8, 18, 10, h - 18, 2), K.wood) + pc(R(522, 18, 10, h - 18, 2), K.wood)
          + pc(C(13, 14, 7.5), K.gold, { sh: false }) + pc(C(527, 14, 7.5), K.gold, { sh: false });
        const p0 = [13, 26], p1 = [270, 104 + r() * 16], p2 = [527, 26];
        s += ln(`M${p0[0]} ${p0[1]}Q${p1[0]} ${f(p1[1])} ${p2[0]} ${p2[1]}`, K.green, 2.6);
        const bulbs = [K.gold2, K.red, K.cream];
        for (let i = 1; i <= 15; i++) {
          const q = quad(p0, p1, p2, i / 16);
          s += pc(R(q[0] - 2, q[1] - 1, 4, 5), K.green, { sh: false, edge: false }) + pc(C(q[0], q[1] + 9, 6.2), bulbs[i % 3], { dx: 0.8, dy: 1.3 });
          if (i % 3 === 0 || i === 8) lights.push({ x: q[0], y: q[1] + 9, s: 21 });
        }
        s += pine(62 + r() * 14, h - 8, 58, 92, K.green2, true);
        const coats = [K.plum, K.night, K.wine, K.green], o = Math.floor(r() * 4);
        s += person(150 + r() * 24, h - 8, 90, coats[o], K.gold2);
        const qx = 400 + r() * 30;
        s += person(qx, h - 8, 92, coats[(o + 1) % 4], K.cream) + person(qx + 30, h - 8, 58, coats[(o + 2) % 4], K.red);
        s += pc(`M0 ${h}V${h - 11}Q70 ${h - 19} 135 ${h - 11}T270 ${h - 12}T405 ${h - 10}T${w} ${h - 12}V${h}Z`, K.snow, { sh: false });
        layers.push({ x: 20, b: 482, w, h, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 564, h = 60;
        let s = pc(R(0, 28, w, 6), K.wood2, { sh: false }) + pc(R(0, 46, w, 6), K.wood2, { sh: false });
        for (let x = 5; x < w - 12; x += 23) {
          s += pc(poly([[x, 21], [x + 6.5, 11], [x + 13, 21], [x + 13, h], [x, h]]), K.wall, { dx: 0.8, dy: 1.2 });
          if (r() < 0.4) s += pc(poly([[x - 1, 21], [x + 6.5, 9.5], [x + 14, 21], [x + 9, 18], [x + 5, 20.5]]), K.snow, { sh: false, edge: false });
        }
        layers.push({ x: 8, b: 592, w, h, vw: w, vh: h, art: s, lights: [] });
      }
      return { layers, ground: 'snow' };
    },

    // 遠景夜空＋中景教堂＋前景拱門和小樹
    church(r) {
      const layers = [];
      {
        const t = skyArt(r);
        layers.push({ x: 46, b: 144, w: 488, h: 280, vw: t.vw, vh: t.vh, art: t.art, lights: t.lights });
      }
      {
        const w = 400, h = 320, lights = [];
        const flip = r() < 0.5;                              // 鐘塔在左或在右
        const roof = pick(r, [K.wine, K.wine, K.blue]);
        let s = '';
        // 側廂
        s += pc(R(316, 228, 60, 92), K.wall2) + pc(poly([[308, 232], [346, 196], [384, 232]]), roof) + pc(archD(337, 290, 18, 36), K.gold2, { sh: false, edgeColor: K.wood });
        // 鐘塔
        s += pc(R(50, 122, 78, 198), K.wall2);
        s += pc(poly([[40, 126], [89, 24], [138, 126]]), roof, { dy: 3 });
        s += pc(poly([[89, 18], [106, 54], [98, 50], [89, 56], [80, 50], [72, 54]]), K.snow, { sh: false });
        s += pc(R(87, 2, 4.4, 24) + R(80, 8, 18.4, 4.4), K.gold, { sh: false });
        s += pc(archD(77, 178, 24, 34), K.gold2, { sh: false, edgeColor: K.wood });
        s += pc(C(89, 214, 12.5), K.cream, { sh: false, edgeColor: K.wood }) + ln('M89 214V206M89 214H95', K.ink, 1.6);
        s += pc(archD(79, 290, 20, 36), K.gold2, { sh: false, edgeColor: K.wood });
        // 主殿
        s += pc(R(126, 178, 194, 142), K.wall, { dy: 3 });
        s += pc(poly([[122, 182], [223, 94], [324, 182]]), K.wall, { sh: false });
        s += pc(poly([[112, 186], [223, 84], [334, 186], [318, 186], [223, 101], [128, 186]]), roof, { dy: 3 });
        s += pc(poly([[223, 78], [252, 108], [240, 104], [223, 92], [206, 104], [194, 108]]), K.snow, { sh: false });
        s += pc(C(223, 150, 20), K.gold2, { sh: false, edgeColor: K.wood }) + ln('M223 130V170M203 150H243M209 136L237 164M237 136L209 164', mix(roof, '#000000', 0.1), 1.6);
        [146, 174, 256, 284].forEach((x) => { s += pc(archD(x, 268, 18, 44), K.gold2, { sh: false, edgeColor: K.wood }); });
        s += pc(archD(201, 320, 44, 70), K.wood, { sh: false }) + ln('M223 252V320', mix(K.wood, '#000000', 0.35), 1.6);
        s += pc(C(223, 244, 11) + C(223, 244, 5.5), K.green2, { evenodd: true, sh: false }) + pc(C(223, 254, 3), K.red, { sh: false, edge: false });
        s += pc(`M0 ${h}V${h - 8}Q60 ${h - 15} 130 ${h - 8}T270 ${h - 9}T${w} ${h - 8}V${h}Z`, K.snow, { sh: false });
        lights.push({ x: 223, y: 150, s: 50 }, { x: 89, y: 166, s: 30 }, { x: 155, y: 250, s: 26 }, { x: 293, y: 250, s: 26 });
        if (flip) s = `<g transform="translate(${w} 0) scale(-1 1)">${s}</g>`;
        if (flip) lights.forEach((l) => { l.x = w - l.x; });
        layers.push({ x: 90, b: 330, w, h, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 540, h = 240, lights = [];
        let s = pine(50, h - 8, 78, 150, K.green, true) + pine(92, h - 8, 58, 104, K.green2, true)
          + pine(490, h - 8, 78, 142, K.green, true) + pine(448, h - 8, 58, 110, K.green2, true);
        s += pc(star(50, h - 162, 9, 4, 5), K.gold2, { sh: false }) + pc(star(490, h - 154, 9, 4, 5), K.gold2, { sh: false });
        s += pc('M120 240V156A150 132 0 0 1 420 156V240H394V156A124 106 0 0 0 146 156V240Z', K.green2, { dy: 3 });
        const balls = [K.red, K.gold2, K.cream];
        for (let i = 0; i < 13; i++) {
          const a = (190 + i * 13.33) * Math.PI / 180, x = 270 + 137 * Math.cos(a), y = 156 + 119 * Math.sin(a);
          s += pc(C(x, y, i % 2 ? 5 : 6.4), balls[i % 3], { dx: 0.8, dy: 1.3 });
          if (i % 3 === 1) lights.push({ x, y, s: 20 });
        }
        [133, 407].forEach((x) => { s += pc(R(x - 14, 184, 28, 7), K.red, { sh: false }) + pc(R(x - 14, 212, 28, 7), K.red, { sh: false }); });
        s += pc(poly([[270, 38], [245, 23], [247, 52]]), K.red) + pc(poly([[270, 38], [295, 23], [293, 52]]), K.red)
          + pc(poly([[266, 40], [258, 70], [268, 62]]), K.red, { sh: false }) + pc(poly([[274, 40], [282, 70], [272, 62]]), K.red, { sh: false })
          + pc(C(270, 38, 6.5), K.wine, { sh: false });
        s += pc(`M0 ${h}V${h - 11}Q60 ${h - 19} 135 ${h - 10}T270 ${h - 9}T405 ${h - 10}T${w} ${h - 12}V${h}Z`, K.snow, { sh: false });
        layers.push({ x: 20, b: 484, w, h, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 564, h = 56, lights = [];
        let d = `M0 ${h}V26`;
        for (let i = 0; i < 12; i++) d += 'a23.5 18 0 0 1 47 0';
        let s = pc(d + `V${h}Z`, K.green, { dy: -1 });
        const dots = [K.gold2, K.red, K.cream];
        for (let i = 0; i < 12; i++) {
          const x = 23.5 + i * 47 + (r() - 0.5) * 16, y = 24 + r() * 16;
          s += pc(C(x, y, 4.4), dots[i % 3], { dx: 0.6, dy: 1 });
          if (i % 4 === 1) lights.push({ x, y, s: 17 });
          if (r() < 0.45) s += pc(`M${f(i * 47 + 8)} 17a16 10 0 0 1 31 0q-8 5 -15 0t-16 0Z`, K.snow, { sh: false, edge: false });
        }
        layers.push({ x: 8, b: 592, w, h, vw: w, vh: h, art: s, lights });
      }
      return { layers, ground: 'stone' };
    },

    // 遠景海和橋、船＋中景摩天輪＋前景燈飾和欄杆
    harbor(r) {
      const layers = [];
      {
        const w = 540, h = 236;
        let s = pc('M0 236V150Q70 96 150 128T300 120T430 106T540 134V236Z', mix(K.blue, K.green, 0.45), { sh: false });
        // 橋
        const bridge = K.red, t1 = 132 + r() * 30, t2 = t1 + 250;
        s += ln(`M-6 110Q${f(t1 * 0.5)} 104 ${f(t1 + 6)} 34`, bridge, 3) + ln(`M${f(t1 + 6)} 34Q${f((t1 + t2) / 2 + 6)} 168 ${f(t2 + 6)} 34`, bridge, 3) + ln(`M${f(t2 + 6)} 34Q${f(t2 + (w - t2) * 0.5)} 104 ${w + 6} 108`, bridge, 3);
        for (let x = t1 + 28; x < t2 - 10; x += 22) {
          const u = (x - t1) / (t2 - t1), y = (1 - u) * (1 - u) * 34 + 2 * (1 - u) * u * 168 + u * u * 34;
          if (y < 116) s += ln(`M${f(x + 6)} ${f(y)}V120`, bridge, 1.5);
        }
        s += pc(R(-4, 118, w + 8, 8), bridge, { sh: false });
        [t1, t2].forEach((x) => { s += pc(R(x, 28, 12, 130, 2), bridge) + pc(R(x - 3, 22, 18, 8, 2), mix(bridge, '#000000', 0.2), { sh: false }) + pc(R(x - 2, 70, 16, 5), mix(bridge, '#000000', 0.2), { sh: false, edge: false }); });
        // 海
        let d = 'M0 236V156';
        for (let i = 0; i < 18; i++) d += 'q7.5 -7 15 0t15 0';
        s += pc(d + 'V236Z', K.blue, { dy: -1.5 });
        s += pc('M0 236V204q7.5 -6 15 0t15 0' + 't15 0'.repeat(34) + 'V236Z', K.blue2, { sh: false });
        for (let i = 0; i < 9; i++) { const x = 20 + r() * 480, y = 172 + r() * 22; s += ln(`M${f(x)} ${f(y)}q6 -4 12 0t12 0`, K.sky, 1.6); }
        // 船
        const sx = 40 + r() * 330;
        s += pc(poly([[sx, 176], [sx + 96, 176], [sx + 82, 198], [sx + 12, 198]]), K.cream)
          + pc(poly([[sx + 6, 187], [sx + 89, 187], [sx + 82, 198], [sx + 12, 198]]), K.wine, { sh: false, edge: false })
          + pc(R(sx + 26, 160, 40, 16, 2), K.wall2, { sh: false }) + pc(R(sx + 42, 144, 11, 16), K.wine, { sh: false })
          + ln(`M${f(sx + 2)} 174L${f(sx + 47)} 136L${f(sx + 94)} 174`, K.ink, 1.2);
        for (let i = 1; i < 6; i++) { s += `<circle cx="${f(sx + 2 + 45 * i / 6)}" cy="${f(174 - 38 * i / 6)}" r="2.3" fill="${K.gold2}"/><circle cx="${f(sx + 94 - 47 * i / 6)}" cy="${f(174 - 38 * i / 6)}" r="2.3" fill="${K.gold2}"/>`; }
        for (let i = 0; i < 4; i++) s += `<rect x="${f(sx + 30 + i * 9)}" y="165" width="4.5" height="5" fill="${K.gold2}"/>`;
        layers.push({ x: 20, b: 140, w, h, vw: w, vh: h, art: s, lights: [] });
      }
      {
        const w = 380, h = 336, cx = 180, cy = 150, RR = 132, lights = [];
        let s = pc(C(cx, cy, RR) + C(cx, cy, RR - 9), K.cream, { evenodd: true });
        s += `<circle cx="${cx}" cy="${cy}" r="${RR - 34}" fill="none" stroke="${K.gold}" stroke-width="2.4"/>`;
        for (let i = 0; i < 12; i++) { const a = (i * 30 + 15) * Math.PI / 180; s += ln(`M${cx} ${cy}L${f(cx + (RR - 5) * Math.cos(a))} ${f(cy + (RR - 5) * Math.sin(a))}`, K.night, 2.4); }
        const cab = [K.red, K.gold2, K.green3, K.sky, K.wine, K.cream], o = Math.floor(r() * 6);
        for (let i = 0; i < 12; i++) {
          const a = (i * 30 + 15) * Math.PI / 180, x = cx + RR * Math.cos(a), y = cy + RR * Math.sin(a);
          s += pc(R(x - 11, y - 1, 22, 19, 5), cab[(i + o) % 6], { dx: 0.8, dy: 1.3 }) + `<rect x="${f(x - 6.5)}" y="${f(y + 3)}" width="13" height="6" rx="1.5" fill="${K.night}" opacity=".55"/>`;
          const a2 = (i * 30) * Math.PI / 180;
          s += `<circle cx="${f(cx + (RR - 4.5) * Math.cos(a2))}" cy="${f(cy + (RR - 4.5) * Math.sin(a2))}" r="2.6" fill="${K.gold2}"/>`;
          if (i % 3 === 0) lights.push({ x: cx + (RR - 4.5) * Math.cos(a2), y: cy + (RR - 4.5) * Math.sin(a2), s: 18 });
        }
        s += pc(poly([[cx - 7, cy - 4], [cx + 7, cy - 4], [cx + 76, 322], [cx + 60, 322]]), K.night) + pc(poly([[cx + 7, cy - 4], [cx - 7, cy - 4], [cx - 76, 322], [cx - 60, 322]]), K.night);
        s += pc(C(cx, cy, 17), K.gold) + pc(C(cx, cy, 7), K.wine, { sh: false });
        s += pc(R(cx - 96, 316, 192, 20, 3), K.wine) + pc(R(cx - 96, 322, 192, 4), K.cream, { sh: false, edge: false });
        s += pc(R(302, 268, 58, 68), K.wall) + pc(poly([[294, 272], [331, 240], [368, 272]]), K.wine) + pc(R(313, 284, 36, 22, 2), K.gold2, { sh: false, edgeColor: K.wood });
        lights.push({ x: cx, y: cy, s: 40 });
        layers.push({ x: 84 + r() * 30, b: 334, w, h, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 540, h = 176, lights = [];
        let s = '';
        const posts = [66, 270, 474];
        for (let i = 0; i < 2; i++) {
          const p0 = [posts[i], 44], p2 = [posts[i + 1], 44], p1 = [(p0[0] + p2[0]) / 2, 96];
          s += ln(`M${p0[0]} ${p0[1]}Q${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]}`, K.green, 2.4);
          for (let j = 1; j < 8; j++) { const q = quad(p0, p1, p2, j / 8); s += pc(C(q[0], q[1] + 6, 4.8), [K.gold2, K.red, K.cream][j % 3], { dx: 0.6, dy: 1 }); if (j === 4) lights.push({ x: q[0], y: q[1] + 6, s: 18 }); }
        }
        posts.forEach((x) => {
          s += pc(R(x - 3.5, 40, 7, 126), K.night) + pc(R(x - 9, 156, 18, 12, 2), K.night, { sh: false })
            + pc(R(x - 13, 34, 26, 6, 2), K.night, { sh: false }) + pc(C(x, 22, 12), K.gold2, { dx: 0.8, dy: 1.3 }) + pc(poly([[x - 9, 12], [x, 3], [x + 9, 12]]), K.night, { sh: false });
          lights.push({ x, y: 22, s: 36 });
        });
        const tx = r() < 0.5 ? 168 : 372, gx = tx === 168 ? 352 : 136;
        s += pine(tx, h - 10, 70, 104, K.green2, true) + pc(star(tx, h - 118, 9, 4, 5), K.gold2, { sh: false });
        s += gift(gx, h - 10, 44, 36, K.red, K.gold2) + gift(gx + 48, h - 10, 30, 24, K.gold, K.wine);
        const coats = [K.plum, K.wine, K.green, K.night], o = Math.floor(r() * 4), qx = tx === 168 ? 414 : 196;
        s += person(qx, h - 10, 88, coats[o], K.cream) + person(qx + 28, h - 10, 92, coats[(o + 1) % 4], K.gold2);
        s += pc(R(0, h - 12, w, 12), K.wood2, { sh: false }) + ln(`M0 ${h - 6}H${w}`, mix(K.wood2, '#3a2010', 0.4), 1.2);
        layers.push({ x: 20, b: 488, w, h, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 564, h = 76, lights = [];
        let s = pc(R(0, 24, w, 7, 3), K.cream, { sh: false }) + pc(R(0, 48, w, 6, 3), K.cream, { sh: false });
        const n = 8, buoy = 2 + Math.floor(r() * 4);
        for (let i = 0; i < n; i++) {
          const x = 6 + i * (w - 22) / (n - 1);
          s += pc(R(x, 16, 10, h - 16, 2), K.night, { dx: 0.8, dy: 1.3 }) + pc(C(x + 5, 13, 6.5), K.night, { sh: false });
          if (i < n - 1) for (let j = 1; j < 5; j++) {
            const bx = x + 5 + j * (w - 22) / (n - 1) / 5;
            s += `<circle cx="${f(bx)}" cy="20.5" r="2.7" fill="${[K.gold2, K.red, K.gold2, K.sky][j % 4]}"/>`;
            if (j === 2 && i % 2 === 0) lights.push({ x: bx, y: 20.5, s: 15 });
          }
        }
        const bx = 6 + (buoy + 0.5) * (w - 22) / (n - 1) + 5;
        s += pc(C(bx, 42, 19) + C(bx, 42, 9.5), K.red, { evenodd: true });
        [0, 90, 180, 270].forEach((deg) => { s += `<rect x="${f(bx - 3.2)}" y="${f(42 - 19)}" width="6.4" height="9.5" fill="${K.snow}" transform="rotate(${deg + 45} ${f(bx)} 42)"/>`; });
        layers.push({ x: 8, b: 594, w, h, vw: w, vh: h, art: s, lights });
      }
      return { layers, ground: 'pier' };
    },

    // 遠景城市和月亮＋中景紅磚老火車站（中央鐘塔、拱窗）＋前景路燈、小樹、人影＋最前面一列小火車
    station(r) {
      const layers = [];
      {
        const w = 530, h = 236;
        const mx = 90 + r() * 350;
        let s = pc(C(mx, 96, 46), K.cream, { sh: false });
        const back = skyline(r, w, h, 84, 150, 28, 50);
        s += pc(back.d, K.blue2, { sh: false });
        const front = skyline(r, w, h, 40, 96, 32, 62);
        s += pc(front.d, K.night, { dy: 3 });
        front.b.forEach((b) => {
          for (let yy = h - b.h + 16; yy < h - 12; yy += 13) for (let xx = b.x + 7; xx < b.x + b.w - 9; xx += 10) {
            if (r() < 0.28) s += `<rect x="${f(xx)}" y="${f(yy)}" width="4.6" height="6.2" fill="${K.gold2}"/>`;
          }
        });
        layers.push({ x: 25, b: 140, w, h, vw: w, vh: h, art: s, lights: [] });
      }
      {
        const w = 440, h = 300, B = K.brick, B2 = K.brick2, SL = K.slate, lights = [];
        const win = (x, y, ww, hh) => pc(archD(x, y, ww, hh), K.gold2, { sh: false, edgeColor: K.cream, sw: 3 });
        let s = '';
        // 兩側的山牆
        [14, 346].forEach((x0) => {
          s += pc(R(x0, 152, 80, 148), B2);
          s += pc(poly([[x0 - 7, 156], [x0 + 40, 106], [x0 + 87, 156]]), SL, { dy: 3 });
          s += pc(poly([[x0 + 40, 100], [x0 + 62, 126], [x0 + 52, 122], [x0 + 40, 112], [x0 + 28, 122], [x0 + 18, 126]]), K.snow, { sh: false });
          s += pc(C(x0 + 40, 138, 7.5), K.cream, { sh: false, edge: false });
          s += pc(R(x0, 196, 80, 5.5), K.cream, { sh: false, edge: false }) + pc(R(x0, 268, 80, 5.5), K.cream, { sh: false, edge: false });
          s += win(x0 + 28, 262, 24, 50);
        });
        // 大廳
        s += pc(poly([[80, 182], [98, 150], [342, 150], [360, 182]]), SL, { dy: 3 });
        s += pc(R(104, 145, 232, 7, 3), K.snow, { sh: false });
        s += pc(R(88, 180, 264, 120), B, { dy: 3 });
        s += pc(R(88, 200, 264, 5.5), K.cream, { sh: false, edge: false }) + pc(R(88, 268, 264, 5.5), K.cream, { sh: false, edge: false });
        [102, 136, 282, 316].forEach((x) => { s += win(x, 262, 22, 46); });
        // 中央鐘塔
        s += pc(R(184, 60, 72, 240), B, { dy: 3 });
        s += pc(R(184, 108, 72, 5.5), K.cream, { sh: false, edge: false }) + pc(R(184, 172, 72, 5.5), K.cream, { sh: false, edge: false });
        s += win(209, 102, 22, 30);
        s += pc(C(220, 141, 20), K.cream, { sh: false, edgeColor: K.wood, sw: 3 }) + ln('M220 141V128M220 141L229 146', K.ink, 2) + pc(C(220, 141, 2.2), K.ink, { sh: false, edge: false });
        s += pc(R(177, 54, 86, 10, 2), K.cream, { dx: 0.8, dy: 1.3 });
        s += pc(poly([[183, 56], [197, 22], [243, 22], [257, 56]]), SL) + pc(R(194, 18, 52, 6, 3), K.snow, { sh: false });
        s += pc(poly([[212, 20], [220, 0], [228, 20]]), SL, { sh: false }) + pc(C(220, 1, 3.6), K.gold, { sh: false });
        // 入口
        s += pc(archD(194, 300, 52, 74), K.cream, { sh: false, edge: false }) + pc(archD(199, 300, 42, 68), K.gold2, { sh: false, edgeColor: K.wood }) + ln('M220 236V300', K.wood, 1.8);
        s += pc(R(170, 222, 100, 7, 2), K.cream, { dx: 0.8, dy: 1.3 });
        s += pc(`M0 ${h}V${h - 8}Q60 ${h - 15} 140 ${h - 8}T290 ${h - 9}T${w} ${h - 8}V${h}Z`, K.snow, { sh: false });
        lights.push({ x: 220, y: 141, s: 50 }, { x: 220, y: 270, s: 46 }, { x: 113, y: 240, s: 26 }, { x: 327, y: 240, s: 26 });
        layers.push({ x: 43, b: 334, w: 494, h: 337, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 540, h = 180, lights = [];
        let s = '';
        [56, 484].forEach((x) => {
          s += pc(R(x - 3.5, 44, 7, 126), K.night) + pc(R(x - 9, 160, 18, 12, 2), K.night, { sh: false })
            + pc(R(x - 13, 38, 26, 6, 2), K.night, { sh: false }) + pc(C(x, 26, 12), K.gold2, { dx: 0.8, dy: 1.3 }) + pc(poly([[x - 9, 16], [x, 7], [x + 9, 16]]), K.night, { sh: false });
          lights.push({ x, y: 26, s: 36 });
        });
        const left = r() < 0.5, tx = left ? 142 : 398, qx = left ? 372 : 132;
        s += pine(tx, h - 10, 84, 126, K.green2, true) + pc(star(tx, h - 140, 10, 4.4, 5), K.gold2, { sh: false });
        [[-18, 62, K.red], [14, 80, K.gold2], [-4, 100, K.cream], [22, 108, K.red], [-24, 112, K.gold2]].forEach((b) => { s += pc(C(tx + b[0], h - 10 - 126 + b[1], 5), b[2], { dx: 0.6, dy: 1 }); });
        lights.push({ x: tx, y: h - 140, s: 28 });
        s += gift(tx + 44, h - 10, 34, 28, K.wine, K.gold2) + gift(tx - 76, h - 10, 30, 22, K.blue2, K.cream);
        const coats = [K.plum, K.night, K.green, K.wine], o = Math.floor(r() * 4);
        s += person(qx, h - 10, 90, coats[o], K.gold2) + person(qx + 30, h - 10, 60, coats[(o + 1) % 4], K.red) + person(qx + 62, h - 10, 94, coats[(o + 2) % 4], K.cream);
        s += pc(`M0 ${h}V${h - 12}Q60 ${h - 21} 135 ${h - 11}T270 ${h - 12}T405 ${h - 10}T${w} ${h - 13}V${h}Z`, K.snow, { sh: false });
        layers.push({ x: 20, b: 488, w, h, vw: w, vh: h, art: s, lights });
      }
      {
        const w = 446, h = 66, lights = [];
        let s = '';
        for (let x = 4; x < w - 8; x += 20) s += pc(R(x, h - 4, 11, 4), K.wood, { sh: false, edge: false });
        s += pc(R(0, h - 8, w, 4), K.ink, { sh: false });
        const x0 = 26 + r() * 40;
        const wheel = (x, rad) => pc(C(x, h - 8 - rad + 1, rad), K.ink, { sh: false }) + pc(C(x, h - 8 - rad + 1, rad * 0.36), K.gold, { sh: false, edge: false });
        // 火車頭（面向左邊）
        s += pc(poly([[x0 - 12, h - 10], [x0, h - 26], [x0, h - 10]]), K.ink, { sh: false });
        s += pc(poly([[x0 + 10, h - 38], [x0 + 8, h - 58], [x0 + 26, h - 58], [x0 + 24, h - 38]]), K.ink);
        s += pc(R(x0, h - 40, 72, 26, 5), K.wine) + pc(C(x0 + 38, h - 41, 6.5), K.gold, { sh: false }) + pc(R(x0, h - 30, 48, 4), K.gold2, { sh: false, edge: false });
        s += pc(R(x0 + 46, h - 60, 30, 46, 3), K.green) + pc(R(x0 + 42, h - 64, 38, 6, 3), K.snow, { sh: false }) + pc(R(x0 + 53, h - 53, 16, 14, 2), K.gold2, { sh: false, edge: false });
        s += wheel(x0 + 14, 8) + wheel(x0 + 35, 8) + wheel(x0 + 62, 10.5);
        lights.push({ x: x0 + 61, y: h - 46, s: 22 });
        const cars = [K.green2, K.gold, K.blue2], o = Math.floor(r() * 3);
        for (let k = 0; k < 3; k++) {
          const x = x0 + 86 + k * 94;
          s += pc(R(x - 8, h - 22, 10, 3.5), K.ink, { sh: false, edge: false });
          s += pc(R(x, h - 46, 86, 32, 4), cars[(k + o) % 3]) + pc(R(x - 3, h - 51, 92, 7, 3), K.snow, { sh: false });
          for (let j = 0; j < 3; j++) s += pc(R(x + 9 + j * 25, h - 39, 17, 13, 2), K.gold2, { sh: false, edge: false });
          s += wheel(x + 18, 7.5) + wheel(x + 68, 7.5);
          if (k === 1) lights.push({ x: x + 42.5, y: h - 32, s: 22 });
        }
        layers.push({ x: 8, b: 596, w: 564, h: 83.5, vw: w, vh: h, art: s, lights });
      }
      return { layers, ground: 'stone' };
    },

    // 封面：夜空＋小聖誕樹＋禮物
    cover(r) {
      const layers = [];
      const sky = skyArt(r);
      layers.push({ x: 110, b: 232, w: 360, h: 216, vw: sky.vw, vh: sky.vh, art: sky.art, lights: sky.lights });
      const t = treeArt(r);
      layers.push({ x: 180, b: 392, w: 220, h: 257, vw: t.vw, vh: t.vh, art: t.art, lights: t.lights });
      {
        const w = 360, h = 84;
        let s = gift(34, h - 10, 50, 44, K.red, K.gold2) + gift(90, h - 10, 36, 28, K.green2, K.cream)
          + gift(238, h - 10, 34, 30, K.gold, K.wine) + gift(278, h - 10, 48, 50, K.blue2, K.cream);
        s += pc(`M0 ${h}V${h - 11}Q50 ${h - 20} 100 ${h - 11}T200 ${h - 12}T300 ${h - 10}T${w} ${h - 12}V${h}Z`, K.snow, { sh: false });
        layers.push({ x: 110, b: 486, w, h, vw: w, vh: h, art: s, lights: [] });
      }
      return { layers, ground: 'cover' };
    }
  };

  // 印在書頁上的地面
  let uid = 0;
  function groundSVG(kind, r) {
    const id = 'g' + (++uid);
    const blob = kind === 'cover'
      ? 'M84 330Q92 196 290 192Q488 196 496 330L500 468Q494 536 290 532Q86 536 80 468Z'
      : 'M30 246Q38 92 290 88Q542 92 550 246L556 552Q548 618 290 614Q32 618 24 552Z';
    const fill = { plaza: '#dde5dc', snow: '#e2eae8', stone: '#ddd5cf', pier: '#dcc7a4', cover: '#e2eae8' }[kind] || '#e2eae8';
    let inner = '';
    if (kind === 'plaza') {
      for (let i = 0; i < 6; i++) inner += `<ellipse cx="290" cy="348" rx="${64 + i * 48}" ry="${(64 + i * 48) * 0.6}" fill="none" stroke="#5c7468" stroke-opacity=".2" stroke-width="1.6" stroke-dasharray="26 7"/>`;
    } else if (kind === 'stone') {
      for (let y = 110, k = 0; y < 620; y += 30, k++) inner += `<path d="M0 ${y}H580" stroke="#7a675c" stroke-opacity=".2" stroke-width="1.5" stroke-dasharray="44 8" stroke-dashoffset="${k % 2 ? 26 : 0}"/>`;
    } else if (kind === 'pier') {
      inner += `<rect x="0" y="0" width="580" height="216" fill="#b9d0da"/>`;
      for (let i = 0; i < 16; i++) { const x = 50 + r() * 460, y = 104 + r() * 100; inner += `<path d="M${f(x)} ${f(y)}q7 -4 14 0t14 0" fill="none" stroke="#5f8aa3" stroke-opacity=".5" stroke-width="1.5"/>`; }
      for (let y = 216, k = 0; y < 620; y += 34, k++) {
        inner += `<path d="M0 ${y}H580" stroke="#7b5a36" stroke-opacity=".3" stroke-width="1.5"/>`;
        for (let x = (k % 2 ? 90 : 180); x < 580; x += 190) inner += `<path d="M${x} ${y}v34" stroke="#7b5a36" stroke-opacity=".22" stroke-width="1.3"/>`;
      }
    } else {
      for (let i = 0; i < 46; i++) { const x = 40 + r() * 500, y = 110 + r() * 490; inner += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.4 + r() * 2.2)}" fill="#ffffff" fill-opacity=".8"/>`; }
      for (let i = 0; i < 16; i++) { const x = 60 + r() * 460, y = 130 + r() * 450; inner += `<path d="M${f(x)} ${f(y)}q6 -5 13 -1" fill="none" stroke="#8fa6a6" stroke-opacity=".45" stroke-width="1.5" stroke-linecap="round"/>`; }
    }
    return `<svg class="ground" viewBox="0 0 580 640" preserveAspectRatio="none" aria-hidden="true">`
      + `<clipPath id="${id}"><path d="${blob}"/></clipPath>`
      + `<path d="${blob}" fill="${fill}"/><g clip-path="url(#${id})">${inner}</g>`
      + `<path d="${blob}" fill="none" stroke="#2b1d18" stroke-opacity=".16" stroke-width="1.5"/></svg>`;
  }

  // ───────────────────────── 資料 ─────────────────────────

  const RAW = Array.isArray(window.MARKETS) ? window.MARKETS : [];
  const MARKETS = RAW.filter((m) => m && typeof m === 'object').map((m, i) => {
    const src = (o) => (o && typeof o === 'object' ? { title: String(o.title || '').trim(), url: safeUrl(o.url) } : { title: '', url: '' });
    const str = (v) => String(v == null ? '' : v).trim();
    return {
      id: str(m.id) || 'market-' + (i + 1), name: str(m.name) || '（未命名）', city: str(m.city), venue: str(m.venue),
      start: str(m.start), end: str(m.end), hours: str(m.hours), fee: str(m.fee), market: str(m.market), highlight: str(m.highlight),
      scene: SCENES[m.scene] && m.scene !== 'cover' ? m.scene : 'tree',
      source: src(m.source), source2: src(m.source2), checked: str(m.checked), confidence: str(m.confidence) || 'confirmed'
    };
  });
  const COUNT = MARKETS.length + 2;
  const kindOf = (i) => (i === 0 ? 'cover' : i === COUNT - 1 ? 'sources' : 'market');

  const sceneCache = {};
  function sceneOf(i) {
    const kind = kindOf(i);
    if (kind === 'sources') return null;
    if (!sceneCache[i]) {
      const m = MARKETS[i - 1];
      const seed = kind === 'cover' ? hashStr('cover-2026') : hashStr(m.id + '|' + m.scene);
      const sc = SCENES[kind === 'cover' ? 'cover' : m.scene](rng(seed));
      const lr = rng(seed ^ 0x9e3779b9);
      sc.layers.forEach((L) => L.lights.forEach((l) => { l.d = f(3.6 + lr() * 2.6); l.dl = f(-lr() * 6); }));
      sc.groundHTML = groundSVG(sc.ground, rng(seed ^ 0x51ed270b));
      sceneCache[i] = sc;
    }
    return sceneCache[i];
  }

  // ───────────────────────── 做出每一頁的 DOM ─────────────────────────

  function nameClass(name) {
    let n = 0;
    for (const ch of name) n += ch.charCodeAt(0) < 256 ? 0.55 : 1;
    return n <= 9 ? 'name' : n <= 19 ? 'name name--m' : 'name name--s';
  }

  // 名稱後面的括號（例如「… (歐洲聖誕市集)」）整段一起換行，不要從字中間斷開
  function nameHTML(name) {
    const at = name.search(/[(（]/);
    if (at <= 0 || !/[)）]$/.test(name)) return esc(name);
    const head = name.slice(0, at), gap = head.length - head.replace(/ +$/, '').length;
    return `<span class="name-main">${esc(head.slice(0, head.length - gap))}</span>` + head.slice(head.length - gap) + `<span class="name-sub">${esc(name.slice(at))}</span>`;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./i, ''); } catch (err) { return ''; }
  }
  // 一筆來源：標題（太長由 CSS 截成一兩行加省略號）＋網域；沒有網址的來源不顯示
  function sourcesOf(m) { return [m.source, m.source2].filter((s) => s.url); }
  function linkHTML(src, cls) {
    return `<a class="${cls}" href="${esc(src.url)}" target="_blank" rel="noopener" title="${esc(src.title || src.url)}">${esc(src.title || hostOf(src.url) || src.url)}</a>`;
  }

  const fit = {};                        // 文字太多的頁面要縮小一點：{ 'L3': 'tight1', … }

  function buildLeft(i) {
    const kind = kindOf(i);
    const pg = el('article', 'pg pg--L pg--text');
    if (fit['L' + i]) pg.classList.add(fit['L' + i]);
    if (kind === 'cover') {
      pg.classList.add('pg--cover');
      const latest = MARKETS.map((m) => m.checked).filter((d) => parseDate(d)).sort().pop();
      pg.innerHTML = `<p class="kicker">${esc(BOOK.kicker)}</p>`
        + `<h1 class="title"><span class="yr">${esc(BOOK.year)}</span><span class="tw">${esc(BOOK.title)}</span></h1>`
        + `<p class="sub">${esc(BOOK.sub)}</p>`
        + `<svg class="stars" viewBox="0 0 132 22" aria-hidden="true"><path d="M0 11H40M92 11H132" stroke="#8a2433" stroke-opacity=".5"/><path d="${star(52, 11, 6, 2.4, 4)}${star(66, 11, 9.5, 3.6, 4)}${star(80, 11, 6, 2.4, 4)}" fill="#d8a23e"/></svg>`
        + `<p class="meta">收錄 ${MARKETS.length} 個市集${latest ? '　·　查證至 ' + esc(latest) : ''}</p>`;
    } else if (kind === 'market') {
      const m = MARKETS[i - 1];
      const row = (label, value, cls, field) => (value ? `<div class="${cls}"${field ? ` data-field="${field}"` : ''}><dt>${label}</dt><dd>${esc(value)}</dd></div>` : '');
      const srcs = sourcesOf(m);
      const facts = row('市集', m.market, 'f-market', 'market') + row('時間', m.hours, 'f-hours') + row('地點', m.venue, 'f-venue') + row('費用', m.fee, 'f-fee');
      pg.innerHTML = `<p class="kicker">${esc(m.city || '台灣')}</p>`
        + `<h2 class="${nameClass(m.name)}" data-field="name">${nameHTML(m.name)}</h2>`
        + `<p class="dates" data-field="date">${dateHTML(m.start, m.end)}</p>`
        + (facts ? `<dl class="facts">${facts}</dl>` : '')
        + (m.highlight ? `<p class="hl">${esc(m.highlight)}</p>` : '')
        + (m.confidence !== 'confirmed' ? '<p class="note">※ 還沒看到主辦單位的正式公告，出發前請再確認</p>' : '')
        + '<div class="src" data-field="source">'
        + `<p class="src-head"><span>資料來源</span>${m.checked ? `<span class="src-date">查證日 ${esc(m.checked)}</span>` : ''}</p>`
        + srcs.map((s, k) => `<p class="src-item">${linkHTML(s, k ? 'src-title src-title--2' : 'src-title')}<span class="src-host">${esc(hostOf(s.url))}</span></p>`).join('')
        + '</div>';
    } else {
      pg.classList.add('pg--src');
      const half = Math.ceil(MARKETS.length / 2);
      pg.innerHTML = '<p class="kicker">最後一頁</p><h2>資料來源</h2>' + sourceList(0, half);
    }
    return pg;
  }

  function sourceList(from, to) {
    let s = `<ol class="srclist" start="${from + 1}">`;
    for (let k = from; k < to; k++) {
      const m = MARKETS[k];
      s += `<li><span class="no">${String(k + 1).padStart(2, '0')}</span><div class="s-body">`
        + `<div class="s-top"><span class="s-name">${esc(m.name)}</span>${m.checked ? `<span class="s-date">查證日 ${esc(m.checked)}</span>` : ''}</div>`
        + sourcesOf(m).map((src) => `<div class="s-one">${linkHTML(src, 's-title')}<span class="s-url">${esc(src.url)}</span></div>`).join('')
        + '</div></li>';
    }
    return s + '</ol>';
  }

  function buildRight(i) {
    const kind = kindOf(i);
    if (kind === 'sources') {
      const pg = el('article', 'pg pg--R pg--text pg--src');
      if (fit['R' + i]) pg.classList.add(fit['R' + i]);
      const half = Math.ceil(MARKETS.length / 2);
      pg.innerHTML = (MARKETS.length > half ? sourceList(half, MARKETS.length) : '')
        + `<p class="disclaimer">${esc(BOOK.disclaimer)}</p>`
        + '<p class="tail">紙雕場景是示意圖，不是實景。<button type="button" class="linkbtn" data-go="0">回到封面</button></p>';
      return pg;
    }
    const pg = el('div', 'pg pg--R pg--scene');
    pg.innerHTML = sceneOf(i).groundHTML + (kind === 'cover'
      ? '<p class="open-hint">翻開<svg viewBox="0 0 30 20" aria-hidden="true"><path d="M2 10H26M18 3l8 7-8 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></p>'
      : '<p class="caption">紙雕場景為示意</p>');
    return pg;
  }

  function layerSVG(L, forShadow) {
    const vb = `viewBox="0 0 ${L.vw} ${L.vh}" preserveAspectRatio="none" aria-hidden="true"`;
    if (forShadow) return `<svg ${vb}>${L.art}</svg>`;
    const id = ++uid;
    const ao = Math.min(L.vh, 64 * L.vh / L.h);          // 靠近書頁的地方暗一點（大約 64 個設計單位高）
    return `<svg ${vb}><mask id="m${id}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="-10" y="-10" width="${L.vw + 20}" height="${L.vh + 20}"><use href="#a${id}"/></mask>`
      + `<g filter="url(#paperTex)"><g id="a${id}">${L.art}</g></g>`
      + `<rect x="-10" y="${f(L.vh - ao)}" width="${L.vw + 20}" height="${f(ao)}" fill="url(#aoGrad)" mask="url(#m${id})"/></svg>`;
  }

  // 一組立體紙片（和它們的影子）
  function buildPop(sc) {
    const items = sc.layers.map((L, i) => {
      const pos = `--x:${f(L.x)};--b:${L.b};--w:${L.w};--h:${L.h}`;
      const d = el('div', 'layer');
      d.style.cssText = pos;
      d.innerHTML = layerSVG(L, false) + L.lights.map((l) => `<i class="light" style="left:${f(l.x / L.vw * 100)}%;top:${f(l.y / L.vh * 100)}%;--s:${f(l.s * L.w / L.vw)};--d:${l.d}s;--dl:${l.dl}s"></i>`).join('');
      const sh = el('div', 'shadow');
      sh.style.cssText = pos;
      sh.innerHTML = layerSVG(L, true);
      return { el: d, sh, i, p: -1 };
    });
    return { items };
  }

  function setLayer(it, p) {            // p：0 躺平 → 1 立起來（可以稍微超過 1，像紙彈一下）
    if (it.p === p) return;
    it.p = p;
    const ang = STAND * p;
    it.el.style.transform = `translateZ(${f(0.6 * (it.i + 2))}px) rotateX(${(-ang).toFixed(2)}deg)`;
    it.el.style.opacity = clamp(p / 0.3, 0, 1).toFixed(3);
    const s = Math.sin(clamp(ang, 0, 90) * Math.PI / 180);
    it.sh.style.transform = `skewX(${SH_SKEW}deg) scaleY(${(0.02 + SH_LEN * s).toFixed(4)})`;
    it.sh.style.opacity = (s * s).toFixed(3);
  }

  // ───────────────────────── 書本 ─────────────────────────

  const stage = $('#stage'), tiltEl = $('#tilt'), book = $('#book');
  const leftHost = $('#pageLeft .host'), rightHost = $('#pageRight .host');
  const castL = $('#pageLeft .cast'), castR = $('#pageRight .cast');
  const shadowsEl = $('#pageRight .shadows'), popEl = $('#pageRight .pop');
  const sheetHost = $('#sheet .host');
  const btnPrev = $('#btnPrev'), btnNext = $('#btnNext'), indicator = $('#indicator');

  const mqMobile = window.matchMedia(MOBILE_Q), mqReduced = window.matchMedia(REDUCED_Q);

  const S = { page: 0, busy: false, queue: null, pop: null, raised: false, mobile: mqMobile.matches, reduced: mqReduced.matches, waiters: [] };

  // 逐格動畫：只靠 requestAnimationFrame 和 performance.now
  function anim(ms, fn) {
    return new Promise((resolve) => {
      if (ms <= 0) { fn(1); resolve(); return; }
      const t0 = performance.now();
      const tick = () => {
        const t = clamp((performance.now() - t0) / ms, 0, 1);
        fn(t);
        if (t < 1) requestAnimationFrame(tick); else resolve();
      };
      requestAnimationFrame(tick);
    });
  }

  function setLeft(i) {
    if (S.mobile) {
      const nodes = [buildLeft(i)];
      if (kindOf(i) === 'sources') nodes.push(buildRight(i));
      sheetHost.replaceChildren.apply(sheetHost, nodes);
      sheetHost.parentNode.scrollTop = 0;
      leftHost.replaceChildren();
    } else {
      leftHost.replaceChildren(buildLeft(i));
      sheetHost.replaceChildren();
    }
  }

  function setRight(i, p) {
    rightHost.replaceChildren(buildRight(i));
    const sc = sceneOf(i);
    S.pop = sc ? buildPop(sc) : null;
    if (S.pop) {
      popEl.replaceChildren.apply(popEl, S.pop.items.map((it) => it.el));
      shadowsEl.replaceChildren.apply(shadowsEl, S.pop.items.map((it) => it.sh));
      S.pop.items.forEach((it) => setLayer(it, p));
    } else {
      popEl.replaceChildren();
      shadowsEl.replaceChildren();
    }
    S.raised = !!S.pop && p >= 1;
  }

  function updateUI() {
    stage.dataset.kind = kindOf(S.page);
    stage.dataset.page = String(S.page);
    indicator.textContent = `第 ${S.page + 1} / ${COUNT} 頁`;
    btnPrev.disabled = S.page <= 0;
    btnNext.disabled = S.page >= COUNT - 1;
  }

  function foldPop() {
    if (!S.pop || !S.raised) return Promise.resolve();
    const items = S.pop.items, n = items.length;
    S.raised = false;
    return anim(TIME.fold + TIME.foldGap * (n - 1), (t) => {
      const ms = t * (TIME.fold + TIME.foldGap * (n - 1));
      items.forEach((it, k) => {                              // 前面的先躺下
        const local = clamp((ms - (n - 1 - k) * TIME.foldGap) / TIME.fold, 0, 1);
        setLayer(it, 1 - easeInOut(local));
      });
    });
  }

  function risePop() {
    if (!S.pop || S.raised) return Promise.resolve();
    const items = S.pop.items, n = items.length;
    S.raised = true;
    return anim(TIME.rise + TIME.riseGap * (n - 1), (t) => {
      const ms = t * (TIME.rise + TIME.riseGap * (n - 1));
      items.forEach((it, k) => {                              // 後面的先立起來，一層一層往前
        const local = clamp((ms - k * TIME.riseGap) / TIME.rise, 0, 1);
        setLayer(it, local >= 1 ? 1 : Math.max(0, easeOutBack(local)));
      });
    });
  }

  // 翻動中的頁面是暫時的複本：拿掉 data-field，選擇器才只會找到攤平的那一份
  function copyOf(pg) {
    const c = pg.cloneNode(true);
    c.querySelectorAll('[data-field]').forEach((n) => n.removeAttribute('data-field'));
    c.setAttribute('aria-hidden', 'true');
    return c;
  }

  // 文字頁如果裝不下，就整頁字級縮小一級（最多三級）。翻頁前先量好，翻動中的複本才會一樣大
  let fitDone = false;
  function measureFit() {
    if (fitDone || S.mobile) return;
    fitDone = true;
    const probe = el('div', 'host');
    probe.style.visibility = 'hidden';
    leftHost.parentNode.append(probe);
    for (let i = 0; i < COUNT; i++) {
      [['L', buildLeft], ['R', buildRight]].forEach((side) => {
        if (side[0] === 'R' && kindOf(i) !== 'sources') return;
        const pg = side[1](i);
        probe.replaceChildren(pg);
        for (const cls of ['tight1', 'tight2', 'tight3']) {
          if (pg.scrollHeight <= pg.clientHeight + 1) break;
          pg.classList.remove('tight1', 'tight2', 'tight3');
          pg.classList.add(cls);
          fit[side[0] + i] = cls;
        }
      });
    }
    probe.remove();
  }

  // 翻動的那一頁：正面是右頁，背面是下一個跨頁的左頁
  function makeLeaf(frontPg, backPg) {
    const leaf = el('div', 'leaf'), segs = [];
    let parent = leaf;
    for (let i = 0; i < N_SEG; i++) {
      const seg = el('div', 'seg'), fr = el('div', 'seg-f'), bk = el('div', 'seg-b'), shF = el('div', 'seg-sh'), shB = el('div', 'seg-sh');
      seg.style.setProperty('--i', i);
      fr.append(copyOf(frontPg), shF);
      bk.append(copyOf(backPg), shB);
      seg.append(fr, bk);
      parent.append(seg);
      parent = seg;
      segs.push({ seg, fr, bk, shF, shB });
    }
    return { el: leaf, segs };
  }

  function setLeaf(leaf, p) {           // p：0 在右邊攤平 → 1 翻到左邊攤平
    const e = 180 * p, bend = BEND * Math.sin(Math.PI * p);
    const ang = (u) => clamp(e + bend * (u - 0.5) * 2, 0, 180);
    const shade = (a) => (0.4 * Math.pow(Math.sin(a * Math.PI / 180), 1.3)).toFixed(3);
    let prev = 0;
    leaf.segs.forEach((s, i) => {
      const a = ang((i + 0.5) / N_SEG);
      s.seg.style.transform = `rotateY(${(prev - a).toFixed(3)}deg)`;
      prev = a;
      const front = a < 90;
      s.fr.style.visibility = front ? 'visible' : 'hidden';
      s.bk.style.visibility = front ? 'hidden' : 'visible';
      // 每一條的明暗從左邊界漸變到右邊界，條和條之間才看不出接縫
      const s0 = shade(ang(i / N_SEG)), s1 = shade(ang((i + 1) / N_SEG));
      s.shF.style.background = `linear-gradient(90deg, rgba(28,15,7,${s0}), rgba(28,15,7,${s1}))`;
      s.shB.style.background = `linear-gradient(90deg, rgba(28,15,7,${s1}), rgba(28,15,7,${s0}))`;
    });
    const c = Math.cos(e * Math.PI / 180), lift = Math.min(1, Math.sin(Math.PI * p) * 6);
    castR.style.opacity = (Math.max(0, c) * lift).toFixed(3);
    castL.style.opacity = (Math.max(0, -c) * lift).toFixed(3);
  }

  function setFade(v) {
    const o = v.toFixed(3);
    leftHost.style.opacity = o; rightHost.style.opacity = o; shadowsEl.style.opacity = o; sheetHost.style.opacity = o;
    if (S.reduced && S.pop) S.pop.items.forEach((it) => { it.el.style.opacity = o; });
  }

  async function flipTo(to) {
    const from = S.page, forward = to > from;
    if (!S.reduced) await foldPop();
    if (S.mobile || S.reduced) {                              // 手機和「減少動態」：淡出、換頁、淡入
      await anim(TIME.fade, (t) => setFade(1 - t));
      S.page = to;
      setLeft(to);
      setRight(to, S.reduced ? 1 : 0);
      updateUI();
      setFade(0);
      await anim(TIME.fade, (t) => setFade(t));
      return;
    }
    const leaf = forward ? makeLeaf(buildRight(from), buildLeft(to)) : makeLeaf(buildRight(to), buildLeft(from));
    setLeaf(leaf, forward ? 0 : 1);
    book.append(leaf.el);
    if (forward) setRight(to, 0); else setLeft(to);          // 被翻開的那一面先換好，藏在翻動的頁下面
    await anim(TIME.flip, (t) => setLeaf(leaf, forward ? easeInOut(t) : 1 - easeInOut(t)));
    if (forward) setLeft(to); else setRight(to, 0);
    leaf.el.remove();
    castL.style.opacity = '0';
    castR.style.opacity = '0';
    S.page = to;
    updateUI();
  }

  function resolveTarget(action) {
    if (action == null) return null;
    let to = action === 'next' ? S.page + 1 : action === 'prev' ? S.page - 1 : Math.round(Number(action));
    if (!Number.isFinite(to)) return null;
    to = clamp(to, 0, COUNT - 1);
    return to === S.page ? null : to;
  }

  async function run(to) {
    S.busy = true;
    try {
      for (;;) {
        await flipTo(to);
        const next = resolveTarget(S.queue);
        S.queue = null;
        if (next == null) {
          await risePop();
          const late = resolveTarget(S.queue);                // 立起來的途中又按了一次
          S.queue = null;
          if (late == null) break;
          to = late;
        } else {
          to = next;                                          // 連按：中間那頁的紙片不用立起來
        }
      }
    } finally {
      S.busy = false;
      S.waiters.splice(0).forEach((fn) => fn());
    }
  }

  function request(action) {
    if (S.busy) { S.queue = action; return; }                 // 翻頁中再按：只記住最後一次，翻完接著做
    const to = resolveTarget(action);
    if (to != null) run(to);
  }

  const idle = () => new Promise((resolve) => { if (S.busy) S.waiters.push(resolve); else resolve(); });

  window.card = {
    next() { request('next'); return idle(); },
    prev() { request('prev'); return idle(); },
    go(i) { request(i); return idle(); },
    page: () => S.page,
    count: () => COUNT,
    busy: () => S.busy
  };

  // ───────────────────────── 操作 ─────────────────────────

  btnNext.addEventListener('click', () => request('next'));
  btnPrev.addEventListener('click', () => request('prev'));

  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); request('next'); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); request('prev'); }
    else if (e.key === 'Home') { e.preventDefault(); request(0); }
    else if (e.key === 'End') { e.preventDefault(); request(COUNT - 1); }
  });

  // 點右頁往後翻、點左頁往前翻（連結和選取文字時不翻）
  stage.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { request(Number(go.dataset.go)); return; }
    if (e.target.closest('a, button')) return;
    const sel = window.getSelection && window.getSelection();
    if (sel && String(sel).length > 0) return;
    if (e.target.closest('.page-right')) request('next');
    else if (e.target.closest('.page-left')) request('prev');
  });

  // 手機左右滑
  let touch = null;
  stage.addEventListener('touchstart', (e) => {
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (!touch || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) request(dx < 0 ? 'next' : 'prev');
  }, { passive: true });
  stage.addEventListener('touchcancel', () => { touch = null; }, { passive: true });

  // 滑鼠移動時整本書很輕微地跟著傾斜（最多約 ±4.5°，慢慢跟上）
  const tilt = { tx: 0, ty: 0, x: 0, y: 0, raf: 0, last: 0 };
  function tiltStep() {
    const now = performance.now();
    const dt = clamp(now - tilt.last, 0, 64);
    tilt.last = now;
    const k = 1 - Math.exp(-dt / 150);
    tilt.x += (tilt.tx - tilt.x) * k;
    tilt.y += (tilt.ty - tilt.y) * k;
    const done = Math.abs(tilt.tx - tilt.x) + Math.abs(tilt.ty - tilt.y) < 0.004;
    if (done) { tilt.x = tilt.tx; tilt.y = tilt.ty; }
    tiltEl.style.transform = (tilt.x === 0 && tilt.y === 0) ? '' : `rotateX(${tilt.y.toFixed(3)}deg) rotateY(${tilt.x.toFixed(3)}deg)`;
    tilt.raf = done ? 0 : requestAnimationFrame(tiltStep);
  }
  function tiltTo(x, y) {
    tilt.tx = x; tilt.ty = y;
    if (!tilt.raf) { tilt.last = performance.now(); tilt.raf = requestAnimationFrame(tiltStep); }
  }
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || S.mobile || S.reduced) return;
    const nx = clamp(e.clientX / window.innerWidth * 2 - 1, -1, 1), ny = clamp(e.clientY / window.innerHeight * 2 - 1, -1, 1);
    tiltTo(nx * 4.5, ny * -2.6);
  });
  document.documentElement.addEventListener('mouseleave', () => tiltTo(0, 0));

  // 視窗在桌機版面和手機版面之間切換、或「減少動態」設定改變時，重新擺一次
  function remount() {
    S.mobile = mqMobile.matches;
    S.reduced = mqReduced.matches;
    if (S.mobile || S.reduced) tiltTo(0, 0);
    if (S.busy) { idle().then(remount); return; }
    measureFit();
    setFade(1);
    setLeft(S.page);
    setRight(S.page, 1);
    updateUI();
  }
  const onMq = (mq, fn) => (mq.addEventListener ? mq.addEventListener('change', fn) : mq.addListener(fn));
  onMq(mqMobile, remount);
  onMq(mqReduced, remount);

  // ───────────────────────── 開始 ─────────────────────────

  measureFit();
  setLeft(0);
  setRight(0, S.reduced ? 1 : 0);
  updateUI();
  if (!S.reduced) {
    S.busy = true;                                            // 一開始封面的小樹立起來
    setTimeout(() => {
      risePop().then(() => {
        const late = resolveTarget(S.queue);
        S.queue = null;
        if (late != null) { run(late); return; }
        S.busy = false;
        S.waiters.splice(0).forEach((fn) => fn());
      });
    }, TIME.first);
  }
})();
