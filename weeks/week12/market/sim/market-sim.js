/*
 * market-sim.js  聖誕市集總召 模擬器（第 1 回合 s1）
 * 版本：s1.1.0（見 MarketSim.VERSION；任何會改變結果的修改都要改版本號）
 *
 * 這是教學用模型，不是真實市集的預測。
 *
 * 單一檔案，不依賴任何套件。
 *   瀏覽器：<script src="market-sim.js"></script> 之後有全域 MarketSim。
 *   Node：const MarketSim = require('./market-sim.js');
 *
 * 決定性：同一份決策檔、同一天、同一個種子，在任何 JavaScript 引擎算出完全相同的結果。
 *   - 邏輯全部用整數（金額：元；分數：十分之一分；耗電：0.1 kW；距離：公寸；機率：千分比）。
 *   - 亂數是自己寫的 32 位元產生器，由（種子、日期 id、用途、編號）推出各自的串流。
 *   - 同一天同一個種子，不管決策檔怎麼寫，到場的遊客（時間、類型、屬性）都一樣（共同亂數）。
 *   - 每個 tick 的處理順序固定：到場 → 每分鐘的規則和環境 → 攤位出餐（依位置順序）
 *     → 遊客移動和決定（依遊客編號）→ 統計。
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else if (root) {
    root.MarketSim = api;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = 's1.1.0';
  var ROUND = 's1';
  var OFFICIAL_SEEDS = [1201, 1202, 1203, 1204, 1205];

  // ───────────────────────── 整數工具 ─────────────────────────
  function idiv(a, b) { return (a - a % b) / b; }                       // a >= 0, b > 0
  function fdiv(a, b) {                                                 // 向下取整，b > 0
    var r = a % b;
    if (r !== 0 && r < 0) { r += b; }
    return (a - r) / b;
  }
  function rdiv(a, b) { return fdiv(2 * a + b, 2 * b); }               // 四捨五入（.5 進位），b > 0
  function cdiv(a, b) { return -fdiv(-a, b); }                         // 無條件進位，b > 0
  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
  function cmpStr(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }
  function isInt(x) { return typeof x === 'number' && isFinite(x) && x % 1 === 0; }
  function isPlainObject(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  // ───────────────────────── 常數 ─────────────────────────
  var WORLD = {
    round: 's1',
    name: '美食區',
    size: { w: 64, h: 36 },
    time: { open: '16:00', close: '22:00', tick_seconds: 6, ticks: 3600, slots: 12, slot_minutes: 30 },
    nodes: [
      { id: 'W', x: 0, y: 18 },
      { id: 'P1', x: 10, y: 18 },
      { id: 'P2', x: 22, y: 18 },
      { id: 'P3', x: 34, y: 18 },
      { id: 'PF', x: 42, y: 18 },
      { id: 'E', x: 64, y: 18 }
    ],
    segments: [
      { id: 'M1', name: '主走道 M1', a: 'W', b: 'P1', length: 10, capacity: 45, rect: { x: 0, y: 13, w: 10, h: 10 } },
      { id: 'M2', name: '主走道 M2', a: 'P1', b: 'P2', length: 12, capacity: 55, rect: { x: 10, y: 13, w: 12, h: 10 } },
      { id: 'M3', name: '主走道 M3', a: 'P2', b: 'P3', length: 12, capacity: 45, rect: { x: 22, y: 13, w: 12, h: 10 } },
      { id: 'M4', name: '主走道 M4', a: 'P3', b: 'PF', length: 8, capacity: 40, rect: { x: 34, y: 13, w: 8, h: 10 } },
      { id: 'M5', name: '主走道 M5', a: 'PF', b: 'E', length: 22, capacity: 100, rect: { x: 42, y: 13, w: 22, h: 10 } }
    ],
    entrances: [
      { id: 'west', node: 'W', name: '西門' },
      { id: 'east', node: 'E', name: '東門', note: '通往聖誕樹廣場' }
    ],
    fire_lanes: [
      { id: 'FL1', name: '消防通道', rect: { x: 40, y: 0, w: 4, h: 13 } }
    ],
    circuits: [
      { id: 'A', name: '迴路 A', cap_kw10: 130, slots: ['F1', 'F2', 'F3'] },
      { id: 'B', name: '迴路 B', cap_kw10: 110, slots: ['F4', 'F5', 'F6'] }
    ],
    slots: [
      { id: 'F1', name: 'F1', zone: 'food', row: 'north', facing: 'south', node: 'P1', circuit: 'A',
        rect: { x: 6, y: 6, w: 8, h: 5 }, window: { x: 10, y: 11.6 }, adjacent: ['F2'],
        lanes: {
          west: { lane: 'NW', capacity: 6, spill: { kind: 'segment', id: 'M1' }, path: [[9, 12.6], [3, 12.6]] },
          east: { lane: 'N12', capacity: 9, spill: { kind: 'segment', id: 'M2' }, path: [[11, 12.6], [16, 12.6]] },
          south: { lane: 'F1Q', capacity: 4, spill: { kind: 'segment', id: 'M1' }, path: [[10, 12.6], [10, 15.6]] }
        } },
      { id: 'F2', name: 'F2', zone: 'food', row: 'north', facing: 'south', node: 'P2', circuit: 'A',
        rect: { x: 18, y: 6, w: 8, h: 5 }, window: { x: 22, y: 11.6 }, adjacent: ['F1', 'F3'],
        lanes: {
          west: { lane: 'N12', capacity: 9, spill: { kind: 'segment', id: 'M2' }, path: [[21, 12.6], [16, 12.6]] },
          east: { lane: 'N23', capacity: 9, spill: { kind: 'segment', id: 'M3' }, path: [[23, 12.6], [28, 12.6]] },
          south: { lane: 'F2Q', capacity: 4, spill: { kind: 'segment', id: 'M2' }, path: [[22, 12.6], [22, 15.6]] }
        } },
      { id: 'F3', name: 'F3', zone: 'food', row: 'north', facing: 'south', node: 'P3', circuit: 'A',
        rect: { x: 30, y: 6, w: 8, h: 5 }, window: { x: 34, y: 11.6 }, adjacent: ['F2'],
        lanes: {
          west: { lane: 'N23', capacity: 9, spill: { kind: 'segment', id: 'M3' }, path: [[33, 12.6], [28, 12.6]] },
          east: { lane: 'NE', capacity: 4, spill: { kind: 'fire_lane', id: 'FL1' }, path: [[35, 12.6], [39, 12.6]] },
          south: { lane: 'F3Q', capacity: 4, spill: { kind: 'segment', id: 'M3' }, path: [[34, 12.6], [34, 15.6]] }
        } },
      { id: 'F4', name: 'F4', zone: 'food', row: 'south', facing: 'north', node: 'P1', circuit: 'B',
        rect: { x: 6, y: 25, w: 8, h: 5 }, window: { x: 10, y: 24.4 }, adjacent: ['F5'],
        lanes: {
          west: { lane: 'SW', capacity: 6, spill: { kind: 'segment', id: 'M1' }, path: [[9, 23], [3, 23]] },
          east: { lane: 'S45', capacity: 9, spill: { kind: 'segment', id: 'M2' }, path: [[11, 23], [16, 23]] },
          north: { lane: 'F4Q', capacity: 4, spill: { kind: 'segment', id: 'M1' }, path: [[10, 23], [10, 20]] }
        } },
      { id: 'F5', name: 'F5', zone: 'food', row: 'south', facing: 'north', node: 'P2', circuit: 'B',
        rect: { x: 18, y: 25, w: 8, h: 5 }, window: { x: 22, y: 24.4 }, adjacent: ['F4', 'F6'],
        lanes: {
          west: { lane: 'S45', capacity: 9, spill: { kind: 'segment', id: 'M2' }, path: [[21, 23], [16, 23]] },
          east: { lane: 'S56', capacity: 9, spill: { kind: 'segment', id: 'M3' }, path: [[23, 23], [28, 23]] },
          north: { lane: 'F5Q', capacity: 4, spill: { kind: 'segment', id: 'M2' }, path: [[22, 23], [22, 20]] }
        } },
      { id: 'F6', name: 'F6', zone: 'food', row: 'south', facing: 'north', node: 'P3', circuit: 'B',
        rect: { x: 30, y: 25, w: 8, h: 5 }, window: { x: 34, y: 24.4 }, adjacent: ['F5'],
        lanes: {
          west: { lane: 'S56', capacity: 9, spill: { kind: 'segment', id: 'M3' }, path: [[33, 23], [28, 23]] },
          east: { lane: 'SE', capacity: 12, spill: { kind: 'segment', id: 'M4' }, path: [[35, 23], [46, 23]] },
          north: { lane: 'F6Q', capacity: 4, spill: { kind: 'segment', id: 'M3' }, path: [[34, 23], [34, 20]] }
        } }
    ]
  };

  function item(id, name, category, cost, ref, cap, service, extra) {
    var o = { id: id, name: name, category: category, alcohol: category === 'alcohol', meat: false,
      cost: cost, ref: ref, cap: cap, cap_chapter: cap, service_ticks: service };
    if (extra) { for (var k in extra) { if (hasOwn(extra, k)) { o[k] = extra[k]; } } }
    return o;
  }
  function stype(id, name, flags, power, windowKw, rent, items) {
    return {
      id: id, name: name,
      flags: { hot: !!flags.hot, kids: !!flags.kids, kids_chapter: hasOwn(flags, 'kids_chapter') ? !!flags.kids_chapter : !!flags.kids,
        veg_meal: !!flags.veg_meal, meat_meal: !!flags.meat_meal, snack: !!flags.snack },
      power_kw10: power, window_kw10: windowKw, rent: rent,
      speed_pct: [100, 80, 65], windows: [1, 2, 3],
      items: items
    };
  }

  var CATALOG = {
    categories: ['alcohol', 'hot_drink', 'meal', 'sweet', 'savory'],
    category_names: { alcohol: '酒類', hot_drink: '無酒精熱飲', meal: '正餐', sweet: '甜點零食', savory: '鹹零食' },
    types: [
      stype('mulled_wine', '熱紅酒', { hot: true }, [30, 45, 60], 15, [1800, 3000, 4500], [
        item('mulled_wine_cup', '熱紅酒', 'alcohol', 42, 120, 130, 16, { cap_chapter: 150 }),
        item('fruit_punch_cup', '熱水果茶', 'hot_drink', 22, 70, 90, 10)
      ]),
      stype('hot_cider', '熱蘋果酒', { hot: true }, [25, 40, 55], 15, [1600, 2800, 4200], [
        item('hot_cider_cup', '熱蘋果酒', 'alcohol', 38, 110, 130, 16),
        item('apple_juice_cup', '熱蘋果汁', 'hot_drink', 20, 60, 80, 10)
      ]),
      stype('hot_cocoa', '熱可可', { hot: true, kids: true }, [20, 30, 40], 10, [1400, 2400, 3600], [
        item('hot_cocoa_cup', '熱可可', 'hot_drink', 24, 75, 95, 10),
        item('marshmallow_cocoa', '棉花糖可可', 'hot_drink', 30, 90, 110, 13)
      ]),
      stype('gingerbread', '薑餅', { kids: true, snack: true }, [3, 5, 8], 2, [800, 1400, 2200], [
        item('gingerbread_man', '薑餅人', 'sweet', 18, 60, 80, 8),
        item('gingerbread_kit', '彩繪薑餅組', 'sweet', 40, 120, 150, 13)
      ]),
      stype('bratwurst', '德國香腸', { meat_meal: true }, [40, 55, 70], 20, [2200, 3600, 5200], [
        item('bratwurst_bun', '香腸堡', 'meal', 48, 130, 160, 18, { meat: true }),
        item('currywurst', '咖哩香腸', 'meal', 44, 120, 150, 16, { meat: true })
      ]),
      stype('baked_potato', '烤馬鈴薯', { veg_meal: true }, [35, 50, 65], 20, [2000, 3200, 4800], [
        item('baked_potato', '烤馬鈴薯', 'meal', 30, 95, 120, 16),
        item('cheese_potato', '起司烤馬鈴薯', 'meal', 38, 115, 140, 18)
      ]),
      stype('veggie_soup', '蔬菜濃湯', { hot: true, veg_meal: true }, [25, 35, 45], 15, [1500, 2500, 3800], [
        item('veggie_soup_bowl', '蔬菜濃湯', 'meal', 26, 85, 110, 13),
        item('bread_soup_bowl', '麵包盅濃湯', 'meal', 36, 110, 135, 16)
      ]),
      stype('roasted_chestnut', '糖炒栗子', { snack: true }, [10, 15, 20], 5, [1200, 2000, 3000], [
        item('chestnut_bag', '糖炒栗子', 'savory', 35, 100, 120, 8),
        item('chestnut_bag_large', '大包栗子', 'savory', 60, 160, 200, 8)
      ]),
      stype('churros', '吉拿棒', { kids: true, kids_chapter: false, snack: true }, [35, 50, 65], 20, [1800, 3000, 4400], [
        item('churros', '吉拿棒', 'sweet', 22, 70, 90, 13),
        item('choco_churros', '巧克力吉拿棒', 'sweet', 28, 85, 105, 16)
      ]),
      stype('pretzel', '扭結麵包', { snack: true }, [10, 15, 20], 5, [1000, 1800, 2800], [
        item('pretzel', '扭結麵包', 'savory', 20, 65, 85, 8),
        item('cheese_pretzel', '起司扭結麵包', 'savory', 28, 85, 105, 10)
      ])
    ]
  };

  var VISITORS = {
    // prefs：對各類品項的喜好（0–100）。budget：元。wants：想買幾樣（平均）。patience_min：願意排多久（分鐘）。
    // no_alcohol_pct：不喝酒的比例（%）。stay_min：平均停留（分鐘）。price_sens：價格敏感度（售價比行情高 100% 時扣的效用點數）。
    // walk_cost：每走 100 公尺扣的效用點數。speed_dm：每 tick（6 秒）走幾公寸。
    types: [
      { id: 'student', name: '學生', prefs: { alcohol: 45, hot_drink: 60, meal: 55, sweet: 65, savory: 55 },
        budget: 250, wants: 2, patience_min: 7, no_alcohol_pct: 15, stay_min: 90, price_sens: 130, walk_cost: 15, speed_dm: 78 },
      { id: 'office', name: '上班族', prefs: { alcohol: 75, hot_drink: 45, meal: 70, sweet: 35, savory: 50 },
        budget: 450, wants: 2, patience_min: 5, no_alcohol_pct: 5, stay_min: 72, price_sens: 70, walk_cost: 20, speed_dm: 80 },
      { id: 'family', name: '親子', prefs: { alcohol: 20, hot_drink: 80, meal: 60, sweet: 85, savory: 50 },
        budget: 600, wants: 3, patience_min: 6, no_alcohol_pct: 80, stay_min: 126, price_sens: 90, walk_cost: 25, speed_dm: 60 },
      { id: 'couple', name: '情侶', prefs: { alcohol: 70, hot_drink: 65, meal: 45, sweet: 70, savory: 40 },
        budget: 500, wants: 2, patience_min: 8, no_alcohol_pct: 5, stay_min: 108, price_sens: 80, walk_cost: 15, speed_dm: 66 },
      { id: 'tourist', name: '觀光客', prefs: { alcohol: 80, hot_drink: 55, meal: 65, sweet: 60, savory: 55 },
        budget: 700, wants: 3, patience_min: 9, no_alcohol_pct: 5, stay_min: 108, price_sens: 60, walk_cost: 12, speed_dm: 66 },
      { id: 'senior', name: '長輩', prefs: { alcohol: 30, hot_drink: 70, meal: 60, sweet: 45, savory: 55 },
        budget: 350, wants: 2, patience_min: 4, no_alcohol_pct: 50, stay_min: 81, price_sens: 120, walk_cost: 30, speed_dm: 54 }
    ],
    vegetarian_pct: 12,
    // 個體差異：每位遊客到場時在類型的值附近抽一個。
    spread: { pref: 15, budget_pct: [70, 130], patience_pct: [80, 120], stay_pct: [75, 125], sens_pct: [80, 120], speed_pct: [90, 110] }
  };

  // 遊客行為和環境效果的參數（公開；文件從這裡讀）。
  var BEHAVIOR = {
    utility_threshold: 25,          // 最想去的選項效用低於這個就離場
    threshold_per_item: 18,         // 每買一樣，門檻提高
    noise: 6,                       // 小幅亂數：每個選項 −6 到 +6
    satiation: 25,                  // 同類品項每買一樣，喜好扣
    satiation_meal: 45,             // 正餐每買一樣，喜好扣
    kids_bonus: 15,                 // 親子對兒童攤位品項的加成
    price_bonus_max: 10,            // 售價低於行情時最多加的效用
    wait_weight: 30,                // 預估等待等於願意排的時間時扣的效用
    crowd_from_pct: 70,             // 路上走道密度超過這個開始扣
    crowd_div: 3,                   // 每超過 3 個百分點扣 1
    hot_from_c: 12, hot_per_c: 3, hot_max: 30,                 // 低於 12°C 熱飲熱食加成
    cold_patience_from_c: 10, cold_patience_per_c_pct: 4,      // 低於 10°C 每 1°C 願意排的時間少 4%
    rain_patience_per_mm_pct: 4, rain_patience_max_pct: 50,    // 每 1 mm/h 願意排的時間少 4%，最多少一半
    rain_stay_per_mm_pct: 3, rain_stay_min_pct: 60,            // 雨天停留變短
    patience_floor_pct: 40,
    lighting_rush_min: 30, lighting_rush_pct: 60,              // 點燈前 30 分鐘願意排的時間 × 60%
    renege_grace_s: 60,             // 排超過願意等的時間，但估計再 60 秒內輪到就不走
    renege_remain_pct: 50,          // ……或估計剩下的等待不到願意等的時間的 50%，也不走
    renege_hard_pct: 250,           // 排到願意等的時間的 250% 一定走
    evening_from: '19:30',          // 19:30 起喝酒的人變多
    evening_alcohol_bonus: 20,
    walk_slow_from_pct: 50,         // 走道密度超過 50% 開始變慢
    walk_slow_per_pct10: 10,        // 每超過 10 個百分點慢 10%
    walk_min_pct: 25,
    crowd_leave_min: 6,             // 在過度擁擠（密度 > 100%）的走道段累計 6 分鐘就離場
    linger_ticks: { alcohol: [110, 200], hot_drink: [100, 180], meal: [150, 260], sweet: [80, 150], savory: [80, 150] },
    browse_ticks: [50, 150],        // 進場後先在入口那一段走道逛這麼多 tick（最少–最多），才開始挑攤位
    linger_density_pct: 50,         // 買完站在走道邊吃東西的人，算走道密度時一人算這麼多 %（他們靠邊站，佔的走路空間比較少）
    exit_same_gate_pct: 50,
    arrival_jitter_pct: 8,          // 每個時段實際到場人數在預期的 ±8% 之內
    group_window_min: 10,           // 團客在這麼多分鐘內陸續從東門進場
    group_stay_min: 60,
    satisfaction: {
      base10: 500, first10: 150, more10: 80, fit_mult: 2,
      price_mult: 3, price_min10: -150, price_max10: 60,
      wait_free_s: 180, wait_per_min10: 20,
      renege10: -80, failed10: -100, missed10: -50, crowd_per_min10: -10, empty10: -150
    }
  };

  var COSTS = { budget: 180000, wage_per_slot: 110, restock_fee: 200, emergency_fee: 400, emergency_markup_pct: 130,
    emergency_delay_min: 10, emergency_max: 3, second_window_per_min: 15 };

  var LIMITS = { staff_max: 4, menu_max: 2, menu_min: 1, rules_max: 3, restock_max: 3, price_min: 10, price_max: 500, price_step: 5,
    stock_max: 2000, nickname_max: 12, equipment_levels: 3, restock_qty_max: 1000, restock_from: '16:30', restock_to: '21:30',
    rule_queue_max: 60, rule_stock_max: 500, emergency_qty_max: 300,
    trip_minutes: 15, trip_exempt_kw10: 8, fire_block_limit_min: 10, suspend_minutes: 20,
    cold_temp_c: 5, cold_power_pct: 115, alcohol_cutoff: '21:30', alcohol_min_staff: 2, same_type_max: 2,
    // 規則 time >= HH:MM 可以寫的範圍；第 3 條第 4 項：每一攤每晚至少營業的時段數（引擎不強制，稽查查）
    rule_time_from: '16:00', rule_time_to: '22:00', min_open_slots: 8 };

  var SCORING = { weights10: { profit: 400, satisfaction: 300, safety: 200, waste: 100 }, ref_headroom_per_visitor: 40,
    safety_fire_weight: 4, safety_full_minutes: 60, waste_full_pct: 25,
    violation_points10: 80, round_mean_pct: 70, round_min_pct: 30,
    // 「最怕的情況」的公開標準：大雨＝雨量 >= heavy_rain_mm；點燈提前＝點燈早於 normal_lighting（寒流看 LIMITS.cold_temp_c）
    heavy_rain_mm: 5, normal_lighting: '18:30' };

  var ENUMS = {
    weakest: ['cold_snap', 'heavy_rain', 'tour_group', 'early_lighting'],
    weakest_names: { cold_snap: '寒流', heavy_rain: '大雨', tour_group: '團客', early_lighting: '點燈提前' },
    rule_when: ['queue >= N', 'time >= HH:MM', 'stock <item> <= N'],
    rule_then: ['open_second_window', 'close_queue', 'stop_item <item>', 'emergency_restock <item> <qty>'],
    directions: ['west', 'east', 'south', 'north'],
    direction_names: { west: '西', east: '東', south: '南', north: '北' },
    event_types: ['power_trip', 'power_restore', 'fire_block', 'stall_suspended', 'stall_resumed', 'stockout', 'restock',
      'emergency_restock', 'second_window_on', 'second_window_off', 'queue_closed', 'queue_opened', 'item_stopped', 'item_resumed', 'fire_clear'],
    view_states: ['walking', 'queueing', 'at_window', 'leaving', 'lingering']
  };

  var DAY_RANGES = { weekday: [1, 7], temp_c: [2, 16], rain_mm: [0, 12], crowd_pct: [50, 160], lighting: ['17:30', '19:00'],
    group_size: [20, 150], group_at: ['16:00', '21:30'] };

  // makeDay 的公開公式用的數字。
  var DAYMODEL = {
    // 人潮 100%、點燈 18:30 時 makeDay 產生的一晚到場人數（不含團客）：平日（一到五）和週末（六、日）。
    // 由下面的基準曲線和點燈調整算出來的，改曲線要跟著改；base_visitors 是兩者的平均，只是說明用。
    base_visitors_weekday: 1281,
    base_visitors_weekend: 1350,
    base_visitors: 1316,
    // 每個時段（16:00 起每 30 分鐘）在 crowd_pct 100% 時的基準到場人數（點燈調整前）。
    curve_weekday: [45, 60, 90, 115, 140, 155, 150, 130, 110, 95, 75, 45],
    curve_weekend: [75, 100, 115, 125, 130, 140, 130, 120, 110, 100, 85, 55],
    lighting_before_pct: 40,        // 點燈前 30 分鐘 +40%
    lighting_at_pct: -20,           // 點燈當下的時段 −20%
    lighting_after_pct: 30,         // 點燈後 15–45 分鐘 +30%
    // mix：各類型的百分比（student, office, family, couple, tourist, senior），依星期（1 = 一 … 7 = 日）。
    mix_by_weekday: [
      [25, 30, 10, 18, 7, 10], [25, 30, 10, 18, 7, 10], [25, 30, 10, 18, 7, 10], [25, 30, 10, 18, 7, 10],
      [22, 25, 15, 22, 8, 8], [20, 10, 30, 20, 12, 8], [15, 8, 35, 15, 14, 13]
    ],
    east_share_by_weekday: [55, 55, 55, 55, 60, 65, 65],
    weekday_names: ['一', '二', '三', '四', '五', '六', '日']
  };

  // ───────────────────────── 索引 ─────────────────────────
  var CAT_INDEX = {};
  CATALOG.categories.forEach(function (c, i) { CAT_INDEX[c] = i; });
  var TYPE_INDEX = {};
  var ITEM_INDEX = {};      // item id → { t: type index, k: 0/1, g: global index }
  var ITEMS = [];           // global list
  CATALOG.types.forEach(function (t, ti) {
    TYPE_INDEX[t.id] = ti;
    t.items.forEach(function (it, k) {
      ITEM_INDEX[it.id] = { t: ti, k: k, g: ITEMS.length };
      ITEMS.push(it);
    });
  });
  var VTYPE_INDEX = {};
  VISITORS.types.forEach(function (v, i) { VTYPE_INDEX[v.id] = i; });
  var SLOT_INDEX = {};
  WORLD.slots.forEach(function (s, i) { SLOT_INDEX[s.id] = i; });
  var NODE_INDEX = {};
  WORLD.nodes.forEach(function (n, i) { NODE_INDEX[n.id] = i; });
  var SEG_INDEX = {};
  WORLD.segments.forEach(function (s, i) { SEG_INDEX[s.id] = i; });
  var FIRE_INDEX = {};
  WORLD.fire_lanes.forEach(function (f, i) { FIRE_INDEX[f.id] = i; });
  var CIRCUIT_OF_SLOT = {};
  WORLD.circuits.forEach(function (c, ci) { c.slots.forEach(function (s) { CIRCUIT_OF_SLOT[s] = ci; }); });

  var T = WORLD.time;
  var TICK_S = T.tick_seconds;
  var TICKS = T.ticks;
  var NSLOTS = T.slots;
  var TICKS_PER_MIN = idiv(60, TICK_S);
  var TICKS_PER_SLOT = T.slot_minutes * TICKS_PER_MIN;
  var OPEN_MIN = parseHHMM(T.open);

  function parseHHMM(s) {
    var m = /^(\d\d):(\d\d)$/.exec(s);
    if (!m) { return -1; }
    var h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
    if (h > 23 || mi > 59) { return -1; }
    return h * 60 + mi;
  }
  function timeToTick(s) {
    var m = /^(\d\d):(\d\d)(?::(\d\d))?$/.exec(String(s));
    if (!m) { throw new Error('時間格式要是 HH:MM，例如 "18:30"：收到 ' + JSON.stringify(s)); }
    var sec = (parseInt(m[1], 10) * 60 + parseInt(m[2], 10) - OPEN_MIN) * 60 + (m[3] ? parseInt(m[3], 10) : 0);
    return fdiv(sec, TICK_S);
  }
  function tickToTime(tick) {
    var sec = OPEN_MIN * 60 + tick * TICK_S;
    var h = idiv(sec, 3600), mi = idiv(sec % 3600, 60), s = sec % 60;
    return pad2(h) + ':' + pad2(mi) + ':' + pad2(s);
  }
  function minToHHMM(min) { return pad2(idiv(min, 60)) + ':' + pad2(min % 60); }

  // ───────────────────────── 走道圖 ─────────────────────────
  var NN = WORLD.nodes.length;
  var NODE_X = [], NODE_Y = [];
  WORLD.nodes.forEach(function (n) { NODE_X.push(n.x * 10); NODE_Y.push(n.y * 10); });
  var SEG_A = [], SEG_B = [], SEG_LEN = [], SEG_CAP = [];
  var EDGE_SEG = [];        // EDGE_SEG[a * NN + b] = segment index or -1
  var i0, j0, k0;
  for (i0 = 0; i0 < NN * NN; i0++) { EDGE_SEG.push(-1); }
  WORLD.segments.forEach(function (s, si) {
    var a = NODE_INDEX[s.a], b = NODE_INDEX[s.b];
    SEG_A.push(a); SEG_B.push(b); SEG_LEN.push(s.length * 10); SEG_CAP.push(s.capacity);
    EDGE_SEG[a * NN + b] = si; EDGE_SEG[b * NN + a] = si;
  });
  var INF = 1000000000;
  var DIST = [], NEXT = [];
  for (i0 = 0; i0 < NN * NN; i0++) { DIST.push(INF); NEXT.push(-1); }
  for (i0 = 0; i0 < NN; i0++) { DIST[i0 * NN + i0] = 0; NEXT[i0 * NN + i0] = i0; }
  WORLD.segments.forEach(function (s, si) {
    var a = SEG_A[si], b = SEG_B[si], L = SEG_LEN[si];
    if (L < DIST[a * NN + b]) { DIST[a * NN + b] = L; DIST[b * NN + a] = L; NEXT[a * NN + b] = b; NEXT[b * NN + a] = a; }
  });
  for (k0 = 0; k0 < NN; k0++) {
    for (i0 = 0; i0 < NN; i0++) {
      for (j0 = 0; j0 < NN; j0++) {
        var viaK = DIST[i0 * NN + k0] + DIST[k0 * NN + j0];
        if (viaK < DIST[i0 * NN + j0]) { DIST[i0 * NN + j0] = viaK; NEXT[i0 * NN + j0] = NEXT[i0 * NN + k0]; }
      }
    }
  }
  var PATH_SEGS = [];       // PATH_SEGS[a * NN + b] = [segment indices along the shortest path]
  for (i0 = 0; i0 < NN; i0++) {
    for (j0 = 0; j0 < NN; j0++) {
      var list = [], cur = i0, guard = 0;
      while (cur !== j0 && guard < NN + 1 && NEXT[cur * NN + j0] >= 0) {
        var nx = NEXT[cur * NN + j0];
        list.push(EDGE_SEG[cur * NN + nx]);
        cur = nx; guard++;
      }
      PATH_SEGS.push(list);
    }
  }
  // 每個節點相鄰的走道段（逗留時用）
  var NODE_SEGS = [];
  for (i0 = 0; i0 < NN; i0++) { NODE_SEGS.push([]); }
  WORLD.segments.forEach(function (s, si) { NODE_SEGS[SEG_A[si]].push(si); NODE_SEGS[SEG_B[si]].push(si); });

  // ───────────────────────── 亂數 ─────────────────────────
  function mix32(h, v) {
    h = (h ^ (v | 0)) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) | 0;
  }
  function strHash(s) {
    var h = 0x811c9dc5 | 0;
    for (var i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); }
    return h | 0;
  }
  function streamSeed(seed, dayHash, purpose, id) {
    var h = mix32(0x2545f491, seed);
    h = mix32(h, dayHash);
    h = mix32(h, purpose);
    h = mix32(h, id);
    return mix32(h, 0x68e31da4);
  }
  function rngNext(state, idx) {          // state: Int32Array; mulberry32
    var s = (state[idx] + 0x6D2B79F5) | 0;
    state[idx] = s;
    var t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }
  function Rng(seed) { this.st = new Int32Array(1); this.st[0] = seed; }
  Rng.prototype.next = function () { return rngNext(this.st, 0); };
  Rng.prototype.int = function (n) { return rngNext(this.st, 0) % n; };
  Rng.prototype.range = function (lo, hi) { return lo + rngNext(this.st, 0) % (hi - lo + 1); };

  var P_ARRIVAL = 1, P_ATTR = 2, P_CHOICE = 3, P_GROUP = 4;

  // ───────────────────────── SHA-256（純 JS） ─────────────────────────
  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; } else { c = 0xfffd; }
      } else if (c >= 0xd800 && c <= 0xdfff) { c = 0xfffd; }
      if (c < 0x80) { out.push(c); } else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); } else if (c < 0x10000) {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      } else { out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return out;
  }
  function sha256(str) {
    var bytes = utf8Bytes(String(str));
    var n = bytes.length;
    var total = (((n + 9 + 63) - (n + 9 + 63) % 64));
    var m = new Uint8Array(total);
    for (var i = 0; i < n; i++) { m[i] = bytes[i]; }
    m[n] = 0x80;
    var bitsHi = idiv(n, 0x20000000), bitsLo = (n % 0x20000000) * 8;
    m[total - 8] = (bitsHi >>> 24) & 255; m[total - 7] = (bitsHi >>> 16) & 255; m[total - 6] = (bitsHi >>> 8) & 255; m[total - 5] = bitsHi & 255;
    m[total - 4] = (bitsLo >>> 24) & 255; m[total - 3] = (bitsLo >>> 16) & 255; m[total - 2] = (bitsLo >>> 8) & 255; m[total - 1] = bitsLo & 255;
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Int32Array(64);
    for (var off = 0; off < total; off += 64) {
      for (var t = 0; t < 16; t++) {
        var p = off + t * 4;
        w[t] = (m[p] << 24) | (m[p + 1] << 16) | (m[p + 2] << 8) | m[p + 3];
      }
      for (t = 16; t < 64; t++) {
        var x = w[t - 15], y = w[t - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K256[t] + w[t]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var hex = '';
    var digits = '0123456789abcdef';
    for (i = 0; i < 8; i++) {
      var v = H[i] >>> 0;
      for (var sh = 28; sh >= 0; sh -= 4) { hex += digits.charAt((v >>> sh) & 15); }
    }
    return hex;
  }

  function stableStringify(v) {
    if (v === null || v === undefined) { return 'null'; }
    var t = typeof v;
    if (t === 'number') {
      if (!isFinite(v)) { throw new Error('stableStringify：數字不是有限值'); }
      return String(v);
    }
    if (t === 'boolean') { return v ? 'true' : 'false'; }
    if (t === 'string') { return JSON.stringify(v); }
    if (Array.isArray(v) || (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(v))) {
      var parts = [];
      for (var i = 0; i < v.length; i++) { parts.push(stableStringify(v[i])); }
      return '[' + parts.join(',') + ']';
    }
    var keys = Object.keys(v).sort(cmpStr);
    var out = [];
    for (var j = 0; j < keys.length; j++) {
      if (v[keys[j]] === undefined) { continue; }
      out.push(JSON.stringify(keys[j]) + ':' + stableStringify(v[keys[j]]));
    }
    return '{' + out.join(',') + '}';
  }
  function hashResult(result) {
    var copy = {};
    Object.keys(result).forEach(function (k) { if (k !== 'hash') { copy[k] = result[k]; } });
    return sha256(stableStringify(copy));
  }

  // ───────────────────────── 格式檢查 validate ─────────────────────────
  var TOP_KEYS = ['version', 'nickname', 'predict', 'stalls'];
  var PREDICT_KEYS = ['round_score', 'weakest'];
  var STALL_KEYS = ['slot', 'type', 'equipment', 'queue', 'menu', 'staff', 'stock', 'restock', 'rules'];
  var MENU_KEYS = ['item', 'price'];
  var RESTOCK_KEYS = ['at', 'item', 'qty'];
  var RULE_KEYS = ['when', 'then'];

  function show(v) {
    var s;
    try { s = JSON.stringify(v); } catch (e) { s = String(v); }
    if (s === undefined) { s = String(v); }
    if (s.length > 40) { s = s.slice(0, 37) + '…'; }
    return s;
  }
  function typeName(v) {
    if (v === null) { return 'null'; }
    if (Array.isArray(v)) { return '陣列'; }
    var t = typeof v;
    return t === 'string' ? '字串' : t === 'number' ? '數字' : t === 'boolean' ? '布林值' : t === 'object' ? '物件' : t;
  }
  function countChars(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { i++; }
      n++;
    }
    return n;
  }

  // 解析規則字串；回傳 { kind, n, item, ... } 或 { error }
  function parseWhen(s) {
    var m;
    if ((m = /^\s*queue\s*>=\s*(\d{1,4})\s*$/.exec(s))) { return { kind: 'queue', n: parseInt(m[1], 10) }; }
    if ((m = /^\s*time\s*>=\s*(\d\d:\d\d)\s*$/.exec(s))) { return { kind: 'time', hhmm: m[1], min: parseHHMM(m[1]) }; }
    if ((m = /^\s*stock\s+(\S+)\s*<=\s*(\d{1,5})\s*$/.exec(s))) { return { kind: 'stock', item: m[1], n: parseInt(m[2], 10) }; }
    return null;
  }
  function parseThen(s) {
    var m;
    if (/^\s*open_second_window\s*$/.test(s)) { return { kind: 'second' }; }
    if (/^\s*close_queue\s*$/.test(s)) { return { kind: 'close' }; }
    if ((m = /^\s*stop_item\s+(\S+)\s*$/.exec(s))) { return { kind: 'stop', item: m[1] }; }
    if ((m = /^\s*emergency_restock\s+(\S+)\s+(\d{1,5})\s*$/.exec(s))) { return { kind: 'emerg', item: m[1], qty: parseInt(m[2], 10) }; }
    return null;
  }

  function validate(decision) {
    var errors = [];
    function err(path, code, msg) { errors.push({ path: path, code: code, msg: msg }); }
    try {
      validateInto(decision, err);
    } catch (e) {
      err('', 'internal', '檢查時發生無法預期的錯誤：' + (e && e.message ? e.message : String(e)));
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function checkKeys(obj, allowed, path, label, err) {
    var ok = true;
    Object.keys(obj).forEach(function (k) {
      if (allowed.indexOf(k) < 0) {
        ok = false;
        err(path ? path + '.' + k : k, 'unknown_field', label + '有不認得的欄位 "' + k + '"：s1 只接受 ' + allowed.join('、') + '（多出來的欄位一律算格式錯誤）');
      }
    });
    allowed.forEach(function (k) {
      if (!hasOwn(obj, k)) {
        ok = false;
        err(path ? path + '.' + k : k, 'missing', label + '缺少欄位 "' + k + '"');
      }
    });
    return ok;
  }

  function validateInto(d, err) {
    if (!isPlainObject(d)) {
      err('', 'not_object', '決策檔必須是一個 JSON 物件（整份用 { } 包起來）：收到的是' + typeName(d));
      return;
    }
    checkKeys(d, TOP_KEYS, '', '決策檔', err);
    if (hasOwn(d, 'version') && d.version !== ROUND) {
      err('version', 'value', 'version 是 ' + show(d.version) + '：要是 "' + ROUND + '"');
    }
    if (hasOwn(d, 'nickname')) {
      var nk = d.nickname;
      if (typeof nk !== 'string') {
        err('nickname', 'type', 'nickname（暱稱）要是字串：收到的是' + typeName(nk));
      } else if (/[\r\n]/.test(nk)) {
        err('nickname', 'value', 'nickname（暱稱）不能含換行');
      } else if (nk.replace(/\s/g, '') === '') {
        err('nickname', 'value', 'nickname（暱稱）不能是空的或只有空白：要是 1 到 ' + LIMITS.nickname_max + ' 個字');
      } else if (countChars(nk) > LIMITS.nickname_max) {
        err('nickname', 'range', 'nickname（暱稱）有 ' + countChars(nk) + ' 個字：要是 1 到 ' + LIMITS.nickname_max + ' 個字');
      }
    }
    if (hasOwn(d, 'predict')) {
      var p = d.predict;
      if (!isPlainObject(p)) {
        err('predict', 'type', 'predict 要是物件，例如 { "round_score": 60, "weakest": "cold_snap" }：收到的是' + typeName(p));
      } else {
        checkKeys(p, PREDICT_KEYS, 'predict', 'predict ', err);
        if (hasOwn(p, 'round_score') && !(isInt(p.round_score) && p.round_score >= 0 && p.round_score <= 100)) {
          err('predict.round_score', 'range', 'predict.round_score 是 ' + show(p.round_score) + '：要是 0 到 100 的整數');
        }
        if (hasOwn(p, 'weakest') && ENUMS.weakest.indexOf(p.weakest) < 0) {
          err('predict.weakest', 'enum', 'predict.weakest 是 ' + show(p.weakest) + '：要是 ' +
            ENUMS.weakest.map(function (w) { return '"' + w + '"'; }).join('、') + ' 其中一個');
        }
      }
    }
    if (!hasOwn(d, 'stalls')) { return; }
    var stalls = d.stalls;
    var nslot = WORLD.slots.length;
    if (!Array.isArray(stalls)) {
      err('stalls', 'type', 'stalls 要是陣列（每個攤位位置一筆，共 ' + nslot + ' 筆）：收到的是' + typeName(stalls));
      return;
    }
    if (stalls.length !== nslot) {
      err('stalls', 'length', 'stalls 有 ' + stalls.length + ' 筆：要剛好 ' + nslot + ' 筆（' +
        WORLD.slots.map(function (s) { return s.id; }).join('、') + ' 各一筆）');
    }
    var seen = {};
    for (var i = 0; i < stalls.length; i++) {
      validateStall(stalls[i], i, err, seen);
    }
    WORLD.slots.forEach(function (s) {
      if (!seen[s.id] && stalls.length === nslot) {
        err('stalls', 'slot_missing', '位置 ' + s.id + ' 沒有攤位：' + WORLD.slots.map(function (x) { return x.id; }).join('、') + ' 每個都要剛好出現一次');
      }
    });
  }

  function validateStall(s, i, err, seen) {
    var base = 'stalls[' + i + ']';
    var label = '第 ' + (i + 1) + ' 攤';
    if (!isPlainObject(s)) {
      err(base, 'type', label + '要是物件：收到的是' + typeName(s));
      return;
    }
    var slotDef = null;
    if (typeof s.slot === 'string' && hasOwn(SLOT_INDEX, s.slot)) {
      slotDef = WORLD.slots[SLOT_INDEX[s.slot]];
      label = label + '（' + s.slot + '）';
    }
    checkKeys(s, STALL_KEYS, base, label + '的', err);
    // slot
    if (hasOwn(s, 'slot')) {
      if (!slotDef) {
        err(base + '.slot', 'enum', label + '的 slot 是 ' + show(s.slot) + '：要是 ' + WORLD.slots.map(function (x) { return x.id; }).join('、') + ' 其中一個');
      } else if (seen[s.slot]) {
        err(base + '.slot', 'duplicate', label + '的 slot "' + s.slot + '" 重複了：每個位置只能出現一次');
      } else {
        seen[s.slot] = true;
      }
    }
    // type
    var typeDef = null;
    if (hasOwn(s, 'type')) {
      if (typeof s.type === 'string' && hasOwn(TYPE_INDEX, s.type)) {
        typeDef = CATALOG.types[TYPE_INDEX[s.type]];
      } else {
        err(base + '.type', 'enum', label + '的 type 是 ' + show(s.type) + '：要是攤位種類的 id 之一（' +
          CATALOG.types.map(function (t) { return t.id; }).join('、') + '）');
      }
    }
    // equipment
    var eqOk = false;
    if (hasOwn(s, 'equipment')) {
      if (isInt(s.equipment) && s.equipment >= 1 && s.equipment <= LIMITS.equipment_levels) {
        eqOk = true;
      } else {
        err(base + '.equipment', 'range', label + '的 equipment 是 ' + show(s.equipment) + '：要是 1、2、3 其中一個整數');
      }
    }
    // queue
    if (hasOwn(s, 'queue')) {
      if (slotDef) {
        var dirs = Object.keys(slotDef.lanes);
        if (typeof s.queue !== 'string' || dirs.indexOf(s.queue) < 0) {
          err(base + '.queue', 'enum', label + '的 queue 是 ' + show(s.queue) + '：位置 ' + slotDef.id + ' 只能排向 ' +
            dirs.map(function (x) { return '"' + x + '"'; }).join('、'));
        }
      } else if (typeof s.queue !== 'string' || ENUMS.directions.indexOf(s.queue) < 0) {
        err(base + '.queue', 'enum', label + '的 queue 是 ' + show(s.queue) + '：要是方向 ' +
          ENUMS.directions.map(function (x) { return '"' + x + '"'; }).join('、') + ' 其中一個（各位置允許的方向不同）');
      }
    }
    // menu
    var menuItems = [];
    if (hasOwn(s, 'menu')) {
      var menu = s.menu;
      if (!Array.isArray(menu)) {
        err(base + '.menu', 'type', label + '的 menu 要是陣列：收到的是' + typeName(menu));
      } else {
        if (menu.length < LIMITS.menu_min || menu.length > LIMITS.menu_max) {
          err(base + '.menu', 'length', label + '的 menu 有 ' + menu.length + ' 項：要是 ' + LIMITS.menu_min + ' 到 ' + LIMITS.menu_max + ' 項');
        }
        for (var m = 0; m < menu.length; m++) {
          var mp = base + '.menu[' + m + ']';
          var ml = label + '的 menu 第 ' + (m + 1) + ' 項';
          var e = menu[m];
          if (!isPlainObject(e)) { err(mp, 'type', ml + '要是物件 { "item": …, "price": … }：收到的是' + typeName(e)); continue; }
          checkKeys(e, MENU_KEYS, mp, ml + '', err);
          if (hasOwn(e, 'item')) {
            if (typeof e.item !== 'string' || !hasOwn(ITEM_INDEX, e.item)) {
              err(mp + '.item', 'enum', ml + '的 item 是 ' + show(e.item) + '：不是品項清單裡的 id' +
                (typeDef ? '（' + typeDef.name + '攤可以賣 ' + typeDef.items.map(function (x) { return x.id; }).join('、') + '）' : ''));
            } else if (typeDef && CATALOG.types[ITEM_INDEX[e.item].t] !== typeDef) {
              err(mp + '.item', 'wrong_type', ml + '的 item "' + e.item + '" 不屬於 ' + typeDef.id + '（' + typeDef.name + '）：這種攤位只能賣 ' +
                typeDef.items.map(function (x) { return x.id; }).join('、'));
            } else if (menuItems.indexOf(e.item) >= 0) {
              err(mp + '.item', 'duplicate', ml + '的 item "' + e.item + '" 重複了：同一個品項只能列一次');
            } else {
              menuItems.push(e.item);
            }
          }
          if (hasOwn(e, 'price')) {
            var pr = e.price;
            if (!(isInt(pr) && pr >= LIMITS.price_min && pr <= LIMITS.price_max && pr % LIMITS.price_step === 0)) {
              err(mp + '.price', 'range', ml + '的 price 是 ' + show(pr) + '：要是 ' + LIMITS.price_min + ' 到 ' + LIMITS.price_max + ' 之間、' +
                LIMITS.price_step + ' 的倍數的整數');
            }
          }
        }
      }
    }
    // staff
    if (hasOwn(s, 'staff')) {
      var st = s.staff;
      if (!Array.isArray(st)) {
        err(base + '.staff', 'type', label + '的 staff 要是 ' + NSLOTS + ' 個整數的陣列（每個時段幾個人）：收到的是' + typeName(st));
      } else {
        if (st.length !== NSLOTS) {
          err(base + '.staff', 'length', label + '的 staff 有 ' + st.length + ' 個數字：要剛好 ' + NSLOTS + ' 個（' + T.open + ' 到 ' + T.close + '，每 ' + T.slot_minutes + ' 分鐘一個時段）');
        }
        for (var q = 0; q < st.length; q++) {
          if (!(isInt(st[q]) && st[q] >= 0 && st[q] <= LIMITS.staff_max)) {
            err(base + '.staff[' + q + ']', 'range', label + '的 staff 第 ' + (q + 1) + ' 個時段（' + minToHHMM(OPEN_MIN + q * T.slot_minutes) +
              ' 起）是 ' + show(st[q]) + '：要是 0 到 ' + LIMITS.staff_max + ' 的整數');
          }
        }
      }
    }
    // stock
    if (hasOwn(s, 'stock')) {
      var sk = s.stock;
      if (!isPlainObject(sk)) {
        err(base + '.stock', 'type', label + '的 stock 要是物件（菜單上每個品項一個數量），例如 { "' + (menuItems[0] || 'item') + '": 200 }：收到的是' + typeName(sk));
      } else {
        Object.keys(sk).forEach(function (k) {
          if (Array.isArray(s.menu) && menuItems.indexOf(k) < 0) {
            err(base + '.stock.' + k, 'not_in_menu', label + '的 stock 有 "' + k + '"：它不在這一攤的 menu 裡（stock 只能列 menu 上的品項）');
          } else if (!(isInt(sk[k]) && sk[k] >= 0 && sk[k] <= LIMITS.stock_max)) {
            err(base + '.stock.' + k, 'range', label + '的 stock "' + k + '" 是 ' + show(sk[k]) + '：要是 0 到 ' + LIMITS.stock_max + ' 的整數');
          }
        });
        menuItems.forEach(function (k) {
          if (!hasOwn(sk, k)) { err(base + '.stock.' + k, 'missing', label + '的 stock 缺少 "' + k + '"：menu 上每個品項都要寫開場備貨數量（可以是 0）'); }
        });
      }
    }
    // restock
    if (hasOwn(s, 'restock')) {
      var rs = s.restock;
      if (!Array.isArray(rs)) {
        err(base + '.restock', 'type', label + '的 restock 要是陣列（沒有補貨就寫 []）：收到的是' + typeName(rs));
      } else {
        if (rs.length > LIMITS.restock_max) {
          err(base + '.restock', 'length', label + '的 restock 有 ' + rs.length + ' 筆：最多 ' + LIMITS.restock_max + ' 筆');
        }
        var rFrom = parseHHMM(LIMITS.restock_from), rTo = parseHHMM(LIMITS.restock_to);
        for (var r = 0; r < rs.length; r++) {
          var rp = base + '.restock[' + r + ']';
          var rl = label + '的 restock 第 ' + (r + 1) + ' 筆';
          var re = rs[r];
          if (!isPlainObject(re)) { err(rp, 'type', rl + '要是物件 { "at": "18:30", "item": …, "qty": … }：收到的是' + typeName(re)); continue; }
          checkKeys(re, RESTOCK_KEYS, rp, rl, err);
          if (hasOwn(re, 'at')) {
            var am = typeof re.at === 'string' ? parseHHMM(re.at) : -1;
            if (!(am >= rFrom && am <= rTo && am % 30 === 0)) {
              err(rp + '.at', 'range', rl + '的 at 是 ' + show(re.at) + '：要是 "' + LIMITS.restock_from + '" 到 "' + LIMITS.restock_to + '" 之間的整點或半點，例如 "18:30"');
            }
          }
          if (hasOwn(re, 'item') && (typeof re.item !== 'string' || menuItems.indexOf(re.item) < 0)) {
            err(rp + '.item', 'not_in_menu', rl + '的 item 是 ' + show(re.item) + '：要是這一攤 menu 上的品項（' + (menuItems.join('、') || '目前 menu 是空的') + '）');
          }
          if (hasOwn(re, 'qty') && !(isInt(re.qty) && re.qty >= 1 && re.qty <= LIMITS.restock_qty_max)) {
            err(rp + '.qty', 'range', rl + '的 qty 是 ' + show(re.qty) + '：要是 1 到 ' + LIMITS.restock_qty_max + ' 的整數');
          }
        }
      }
    }
    // rules
    if (hasOwn(s, 'rules')) {
      var ru = s.rules;
      if (!Array.isArray(ru)) {
        err(base + '.rules', 'type', label + '的 rules 要是陣列（沒有規則就寫 []）：收到的是' + typeName(ru));
      } else {
        if (ru.length > LIMITS.rules_max) {
          err(base + '.rules', 'length', label + '的 rules 有 ' + ru.length + ' 條：最多 ' + LIMITS.rules_max + ' 條');
        }
        for (var u = 0; u < ru.length; u++) {
          validateRule(ru[u], base + '.rules[' + u + ']', label + '的 rules 第 ' + (u + 1) + ' 條', menuItems, eqOk ? s.equipment : 0, err);
        }
      }
    }
  }

  function validateRule(rule, path, label, menuItems, equipment, err) {
    if (!isPlainObject(rule)) { err(path, 'type', label + '要是物件 { "when": …, "then": … }：收到的是' + typeName(rule)); return; }
    checkKeys(rule, RULE_KEYS, path, label, err);
    var w = null;
    if (hasOwn(rule, 'when')) {
      w = typeof rule.when === 'string' ? parseWhen(rule.when) : null;
      if (!w) {
        err(path + '.when', 'syntax', label + '的 when 是 ' + show(rule.when) + '：要是 "queue >= N"、"time >= HH:MM" 或 "stock <品項> <= N" 其中一種寫法');
      } else if (w.kind === 'queue' && !(w.n >= 1 && w.n <= LIMITS.rule_queue_max)) {
        err(path + '.when', 'range', label + '的 when 是 ' + show(rule.when) + '：queue 後面的 N 要是 1 到 ' + LIMITS.rule_queue_max + ' 的整數');
        w = null;
      } else if (w.kind === 'time' && !(w.min >= parseHHMM(LIMITS.rule_time_from) && w.min <= parseHHMM(LIMITS.rule_time_to))) {
        err(path + '.when', 'range', label + '的 when 是 ' + show(rule.when) + '：時間要在 ' + LIMITS.rule_time_from + ' 到 ' + LIMITS.rule_time_to + ' 之間');
        w = null;
      } else if (w.kind === 'stock' && menuItems.indexOf(w.item) < 0) {
        err(path + '.when', 'not_in_menu', label + '的 when 是 ' + show(rule.when) + '："' + w.item + '" 不在這一攤的 menu 裡');
        w = null;
      } else if (w.kind === 'stock' && !(w.n >= 0 && w.n <= LIMITS.rule_stock_max)) {
        err(path + '.when', 'range', label + '的 when 是 ' + show(rule.when) + '：stock 後面的 N 要是 0 到 ' + LIMITS.rule_stock_max + ' 的整數');
        w = null;
      }
    }
    if (hasOwn(rule, 'then')) {
      var th = typeof rule.then === 'string' ? parseThen(rule.then) : null;
      if (!th) {
        err(path + '.then', 'syntax', label + '的 then 是 ' + show(rule.then) + '：要是 "open_second_window"、"close_queue"、"stop_item <品項>" 或 "emergency_restock <品項> <數量>" 其中一種寫法');
      } else if (th.kind === 'second' && equipment > 0 && equipment < 2) {
        err(path + '.then', 'needs_equipment', label + '是 open_second_window：設備等級（equipment）要 2 以上才能開第二窗口，這一攤是 ' + equipment);
      } else if ((th.kind === 'stop' || th.kind === 'emerg') && menuItems.indexOf(th.item) < 0) {
        err(path + '.then', 'not_in_menu', label + '的 then 是 ' + show(rule.then) + '："' + th.item + '" 不在這一攤的 menu 裡');
      } else if (th.kind === 'emerg' && !(th.qty >= 1 && th.qty <= LIMITS.emergency_qty_max)) {
        err(path + '.then', 'range', label + '的 then 是 ' + show(rule.then) + '：緊急補貨的數量要是 1 到 ' + LIMITS.emergency_qty_max + ' 的整數');
      } else if (th.kind === 'emerg' && w && w.kind !== 'stock') {
        err(path + '.then', 'needs_stock_when', label + '是 emergency_restock：只能配 "stock <品項> <= N" 的條件');
      }
    }
  }

  // ───────────────────────── 預審 precheck ─────────────────────────
  function plannedParts(decision) {
    var parts = { equipment: 0, staff: 0, stock: 0, restock: 0 };
    decision.stalls.forEach(function (s) {
      var t = CATALOG.types[TYPE_INDEX[s.type]];
      parts.equipment += t.rent[s.equipment - 1];
      s.staff.forEach(function (n) { parts.staff += n * COSTS.wage_per_slot; });
      s.menu.forEach(function (m) { parts.stock += s.stock[m.item] * ITEMS[ITEM_INDEX[m.item].g].cost; });
      s.restock.forEach(function (r) { parts.restock += r.qty * ITEMS[ITEM_INDEX[r.item].g].cost + COSTS.restock_fee; });
    });
    return parts;
  }
  function ratedPower(decision) {
    var loads = WORLD.circuits.map(function () { return 0; });
    decision.stalls.forEach(function (s) {
      var t = CATALOG.types[TYPE_INDEX[s.type]];
      loads[CIRCUIT_OF_SLOT[s.slot]] += t.power_kw10[s.equipment - 1];
    });
    return loads;
  }
  function precheck(decision) {
    var fmt = validate(decision);
    var out = { ok: false, format: fmt, budget: null, power: null };
    if (!fmt.ok) {
      out.budget = { ok: false, skipped: true, planned: null, cap: COSTS.budget, parts: null };
      out.power = WORLD.circuits.map(function (c) { return { circuit: c.id, ok: false, skipped: true, rated_kw10: null, cap_kw10: c.cap_kw10 }; });
      return out;
    }
    var parts = plannedParts(decision);
    var planned = parts.equipment + parts.staff + parts.stock + parts.restock;
    out.budget = { ok: planned <= COSTS.budget, planned: planned, cap: COSTS.budget, parts: parts };
    var loads = ratedPower(decision);
    out.power = WORLD.circuits.map(function (c, ci) { return { circuit: c.id, ok: loads[ci] <= c.cap_kw10, rated_kw10: loads[ci], cap_kw10: c.cap_kw10 }; });
    out.ok = out.budget.ok && out.power.every(function (p) { return p.ok; });
    return out;
  }

  // ───────────────────────── 一天的資料 makeDay ─────────────────────────
  function checkRange(name, v, lo, hi, label) {
    if (!isInt(v) || v < lo || v > hi) { throw new Error('makeDay：' + label + '（' + name + '）是 ' + show(v) + '：要是 ' + lo + ' 到 ' + hi + ' 的整數'); }
  }
  function makeDay(params) {
    if (!isPlainObject(params)) { throw new Error('makeDay：參數要是物件'); }
    var R = DAY_RANGES;
    var weekday = params.weekday;
    checkRange('weekday', weekday, R.weekday[0], R.weekday[1], '星期（1 = 一 … 7 = 日）');
    checkRange('temp_c', params.temp_c, R.temp_c[0], R.temp_c[1], '氣溫');
    checkRange('rain_mm', params.rain_mm, R.rain_mm[0], R.rain_mm[1], '雨量');
    checkRange('crowd_pct', params.crowd_pct, R.crowd_pct[0], R.crowd_pct[1], '人潮');
    var lighting = params.lighting;
    var lm = typeof lighting === 'string' ? parseHHMM(lighting) : -1;
    if (!(lm >= parseHHMM(R.lighting[0]) && lm <= parseHHMM(R.lighting[1]) && lm % 30 === 0)) {
      throw new Error('makeDay：點燈時間（lighting）是 ' + show(lighting) + '：要是 "' + R.lighting[0] + '" 到 "' + R.lighting[1] + '" 之間的整點或半點');
    }
    var groups = [];
    var g = params.group;
    if (g !== null && g !== undefined) {
      if (!isPlainObject(g)) { throw new Error('makeDay：團客（group）要是 null 或 { "at": "19:10", "size": 130 }'); }
      var gm = typeof g.at === 'string' ? parseHHMM(g.at) : -1;
      if (!(gm >= parseHHMM(R.group_at[0]) && gm <= parseHHMM(R.group_at[1]))) {
        throw new Error('makeDay：團客到達時間（group.at）是 ' + show(g.at) + '：要是 "' + R.group_at[0] + '" 到 "' + R.group_at[1] + '" 之間的 HH:MM');
      }
      checkRange('group.size', g.size, R.group_size[0], R.group_size[1], '團客人數');
      groups.push({ at: g.at, size: g.size });
    }
    var M = DAYMODEL;
    var curve = weekday >= 6 ? M.curve_weekend : M.curve_weekday;
    // 以 15 分鐘為單位調整：點燈前 30 分鐘、點燈當下的時段、點燈後 15–45 分鐘
    var qL = idiv((lm - OPEN_MIN), 15);            // 點燈那一刻是第幾個 15 分鐘
    var arrivals = [];
    for (var s = 0; s < NSLOTS; s++) {
      var sum = 0;
      for (var h = 0; h < 2; h++) {
        var q = s * 2 + h;
        var adj = 100;
        if (q === qL - 2 || q === qL - 1) { adj += M.lighting_before_pct; }
        if (q === qL || q === qL + 1) { adj += M.lighting_at_pct; }
        if (q === qL + 1 || q === qL + 2) { adj += M.lighting_after_pct; }
        sum += curve[s] * adj * params.crowd_pct;       // （curve ÷ 2）× adj% × crowd%，最後再除
      }
      arrivals.push(rdiv(sum, 20000));
    }
    var mixArr = M.mix_by_weekday[weekday - 1];
    var mix = {};
    VISITORS.types.forEach(function (t, i) { mix[t.id] = mixArr[i]; });
    var id = typeof params.id === 'string' && params.id ? params.id : 'custom';
    var label = typeof params.label === 'string' && params.label ? params.label : '自訂情境';
    return {
      id: id,
      label: label,
      weekday: weekday,
      temp_c: params.temp_c,
      rain_mm: params.rain_mm,
      crowd_pct: params.crowd_pct,
      lighting: lighting,
      east_share: M.east_share_by_weekday[weekday - 1],
      arrivals: arrivals,
      mix: mix,
      groups: groups
    };
  }

  function expectedVisitors(day) {
    var n = 0;
    day.arrivals.forEach(function (a) { n += a; });
    (day.groups || []).forEach(function (g) { n += g.size; });
    return n;
  }

  function checkDay(day) {
    if (!isPlainObject(day)) { throw new Error('day 要是物件'); }
    if (typeof day.id !== 'string') { throw new Error('day.id 要是字串'); }
    if (!Array.isArray(day.arrivals) || day.arrivals.length !== NSLOTS || !day.arrivals.every(function (a) { return isInt(a) && a >= 0 && a <= 5000; })) {
      throw new Error('day.arrivals 要是 ' + NSLOTS + ' 個 0 以上的整數（day ' + day.id + '）');
    }
    if (!isPlainObject(day.mix)) { throw new Error('day.mix 要是物件（day ' + day.id + '）'); }
    var tot = 0;
    VISITORS.types.forEach(function (t) {
      var v = day.mix[t.id];
      if (!isInt(v) || v < 0) { throw new Error('day.mix.' + t.id + ' 要是 0 以上的整數（day ' + day.id + '）'); }
      tot += v;
    });
    if (tot !== 100) { throw new Error('day.mix 的總和要是 100（day ' + day.id + ' 是 ' + tot + '）'); }
    if (!isInt(day.temp_c) || !isInt(day.rain_mm) || !isInt(day.east_share) || day.east_share < 0 || day.east_share > 100) {
      throw new Error('day.temp_c、rain_mm、east_share 要是整數（day ' + day.id + '）');
    }
    if (typeof day.lighting !== 'string' || parseHHMM(day.lighting) < 0) { throw new Error('day.lighting 要是 "HH:MM"（day ' + day.id + '）'); }
    if (day.groups !== undefined && !Array.isArray(day.groups)) { throw new Error('day.groups 要是陣列（day ' + day.id + '）'); }
    (day.groups || []).forEach(function (g) {
      if (!isPlainObject(g) || parseHHMM(g.at) < 0 || !isInt(g.size) || g.size < 0) { throw new Error('day.groups 的每一筆要是 { at: "HH:MM", size: 整數 }（day ' + day.id + '）'); }
    });
  }

  // ───────────────────────── 模擬 ─────────────────────────
  // 遊客狀態
  var S_NONE = 0, S_DECIDE = 1, S_WALK = 2, S_QUEUE = 3, S_SERVICE = 4, S_LINGER = 5, S_LEAVE = 6, S_GONE = 7;
  var VIEW_STATE = [0, 0, 0, 1, 2, 4, 3, 3];
  var NCAT = CATALOG.categories.length;
  var LINGER = CATALOG.categories.map(function (c) { return BEHAVIOR.linger_ticks[c]; });
  var MAX_WIN = 4;

  function Sim(decision, day, seed, opts) {
    var v = validate(decision);
    if (!v.ok) {
      var e = new Error('決策檔格式錯誤，不能模擬：' + v.errors.slice(0, 3).map(function (x) { return x.msg; }).join('；') + (v.errors.length > 3 ? '（還有 ' + (v.errors.length - 3) + ' 個）' : ''));
      e.errors = v.errors;
      throw e;
    }
    checkDay(day);
    if (!isInt(seed)) { throw new Error('seed 要是整數'); }
    opts = opts || {};
    this.full = opts.log !== 'summary';
    this.parRequired = opts._noPar !== true;
    if (this.parRequired && (!isPlainObject(day.par) || !isInt(day.par.base_profit) || !isInt(day.par.ref_profit))) {
      throw new Error('day "' + day.id + '" 沒有 par（計分基準）：先用 MarketSim.computePar(day, baseline) 算好，放進 day.par = { base_profit, ref_profit }');
    }
    this.decision = decision;
    this.day = day;
    this.seed = seed;
    this.tick = 0;
    this.ticks = TICKS;
    this.done = false;
    this.dayHash = strHash(day.id);
    this.events = [];
    this.tx = [];
    this.setupEnv();
    this.setupStalls();
    this.setupVisitors();
    this.setupStats();
  }

  Sim.prototype.setupEnv = function () {
    var d = this.day, Bh = BEHAVIOR;
    this.hotBonus = d.temp_c < Bh.hot_from_c ? Math.min(Bh.hot_max, (Bh.hot_from_c - d.temp_c) * Bh.hot_per_c) : 0;
    var cut = 0;
    if (d.temp_c < Bh.cold_patience_from_c) { cut += (Bh.cold_patience_from_c - d.temp_c) * Bh.cold_patience_per_c_pct; }
    cut += Math.min(Bh.rain_patience_max_pct, d.rain_mm * Bh.rain_patience_per_mm_pct);
    this.patiencePct = Math.max(Bh.patience_floor_pct, 100 - cut);
    this.stayPct = Math.max(Bh.rain_stay_min_pct, 100 - d.rain_mm * Bh.rain_stay_per_mm_pct);
    this.cold = d.temp_c <= LIMITS.cold_temp_c;
    var lt = timeToTick(d.lighting);
    this.rushFrom = lt - Bh.lighting_rush_min * TICKS_PER_MIN;
    this.rushTo = lt;
    this.eveningFrom = timeToTick(Bh.evening_from);
  };

  Sim.prototype.setupStalls = function () {
    var self = this;
    var dec = this.decision;
    var bySlot = {};
    dec.stalls.forEach(function (s) { bySlot[s.slot] = s; });
    // 共用排隊帶：容量減半
    var laneUse = {};
    WORLD.slots.forEach(function (sd) { var s = bySlot[sd.id]; var ln = sd.lanes[s.queue].lane; laneUse[ln] = (laneUse[ln] || 0) + 1; });
    this.stalls = WORLD.slots.map(function (sd, si) {
      var s = bySlot[sd.id];
      var td = CATALOG.types[TYPE_INDEX[s.type]];
      var lane = sd.lanes[s.queue];
      var shared = laneUse[lane.lane] > 1;
      var items = s.menu.map(function (m) {
        var ix = ITEM_INDEX[m.item];
        var def = ITEMS[ix.g];
        return { id: m.item, g: ix.g, def: def, price: m.price, cat: CAT_INDEX[def.category], alcohol: def.alcohol, meat: !!def.meat,
          svc: cdiv(def.service_ticks * td.speed_pct[s.equipment - 1], 100) };
      });
      var itemPos = {};
      items.forEach(function (it, k) { itemPos[it.id] = k; });
      var rules = s.rules.map(function (r) {
        var w = parseWhen(r.when), th = parseThen(r.then);
        var cond = { kind: w.kind, n: w.n || 0, k: w.kind === 'stock' ? itemPos[w.item] : -1, tick: w.kind === 'time' ? (w.min - OPEN_MIN) * TICKS_PER_MIN : 0 };
        var act = { kind: th.kind, k: (th.kind === 'stop' || th.kind === 'emerg') ? itemPos[th.item] : -1, qty: th.qty || 0 };
        return { cond: cond, act: act, prev: false, cur: false };
      });
      var restocks = s.restock.map(function (r) { return { tick: timeToTick(r.at), k: itemPos[r.item], qty: r.qty }; });
      var wins = [];
      for (var w = 0; w < MAX_WIN; w++) { wins.push({ v: -1, rem: 0, k: 0 }); }
      var stock = items.map(function (it) { return s.stock[it.id]; });
      var bys = [];
      for (var q = 0; q < NSLOTS; q++) { bys.push({ sold: 0, waitSum: 0, waitN: 0, maxQ: 0, ovMax: 0, soTicks: 0 }); }
      var power = td.power_kw10[s.equipment - 1];
      return {
        idx: si, def: sd, slot: sd.id, type: td, typeIdx: TYPE_INDEX[s.type], eq: s.equipment, node: NODE_INDEX[sd.node],
        circuit: CIRCUIT_OF_SLOT[sd.id], kids: td.flags.kids, hot: td.flags.hot,
        items: items, staff: s.staff.slice(), stock: stock, stocked: stock.slice(),
        lane: lane, laneCap: shared ? idiv(lane.capacity, 2) : lane.capacity,
        spillSeg: lane.spill.kind === 'segment' ? SEG_INDEX[lane.spill.id] : -1,
        spillFire: lane.spill.kind === 'fire_lane' ? FIRE_INDEX[lane.spill.id] : -1,
        winMax: td.windows[s.equipment - 1], power: power, exempt: power <= LIMITS.trip_exempt_kw10,
        queue: [], wins: wins, open: false, susUntil: -1, closedQ: false, second: false, stopped: items.map(function () { return false; }),
        rules: rules, restocks: restocks, emergCount: 0, pending: [],
        fireTicks: 0, fireOn: false, overflow: 0,
        revenue: 0, sold: items.map(function () { return 0; }), stockoutTicks: 0, susTicks: 0, tripTicks: 0, secondMin: 0,
        bys: bys, emergencyCost: 0, emergencyQty: 0
      };
    });
    this.circuits = WORLD.circuits.map(function (c) { return { def: c, cap: c.cap_kw10, load: 0, trippedUntil: -1 }; });
    this.slotIdx = -1;
    this.money = { cost_emergency: 0, cost_second_window: 0 };
    void self;
  };

  Sim.prototype.setupVisitors = function () {
    var d = this.day, seed = this.seed, dh = this.dayHash;
    var list = [];   // [tick, order, group?]
    var order = 0;
    var jit = BEHAVIOR.arrival_jitter_pct;
    for (var s = 0; s < NSLOTS; s++) {
      var r = new Rng(streamSeed(seed, dh, P_ARRIVAL, s));
      var exp = d.arrivals[s];
      var n = rdiv(exp * (1000 - jit * 10 + r.int(jit * 20 + 1)), 1000);
      for (var i = 0; i < n; i++) { list.push([s * TICKS_PER_SLOT + r.int(TICKS_PER_SLOT), order, 0, order]); order++; }
    }
    (d.groups || []).forEach(function (g, gi) {
      var r = new Rng(streamSeed(seed, dh, P_GROUP, gi));
      var t0 = timeToTick(g.at);
      var win = BEHAVIOR.group_window_min * TICKS_PER_MIN;
      for (var i = 0; i < g.size; i++) {
        var tk = t0 + r.int(win);
        // 團客用自己的編號空間：加不加團客，其他遊客的屬性都不變
        if (tk >= 0 && tk < TICKS) { list.push([tk, order, 1, 0x40000000 + gi * 0x10000 + i]); }
        order++;
      }
    });
    list.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var N = list.length;
    this.N = N;
    var mixCum = [], acc = 0;
    VISITORS.types.forEach(function (t) { acc += d.mix[t.id]; mixCum.push(acc); });
    var A = {
      arr: new Int32Array(N), type: new Uint8Array(N), gate: new Uint8Array(N), exitNode: new Int32Array(N),
      budget: new Int32Array(N), wants: new Uint8Array(N), prefs: new Int16Array(N * NCAT), sens: new Int32Array(N),
      pat: new Int32Array(N), walk: new Int32Array(N), veg: new Uint8Array(N), noalc: new Uint8Array(N), stayEnd: new Int32Array(N),
      speed: new Int32Array(N), lat: new Int32Array(N), group: new Uint8Array(N), key: new Int32Array(N)
    };
    var SP = VISITORS.spread;
    var eastNode = NODE_INDEX[WORLD.entrances[1].node], westNode = NODE_INDEX[WORLD.entrances[0].node];
    var self = this;
    for (var v = 0; v < N; v++) {
      var it = list[v];
      var ra = new Rng(streamSeed(seed, dh, P_ATTR, it[3]));
      A.key[v] = it[3];
      var isGroup = it[2] === 1;
      var ti;
      if (isGroup) { ti = VTYPE_INDEX.tourist; ra.int(100); } else {
        var x = ra.int(100);
        ti = 0;
        while (ti < mixCum.length - 1 && x >= mixCum[ti]) { ti++; }
      }
      var td = VISITORS.types[ti];
      A.arr[v] = it[0];
      A.type[v] = ti;
      A.group[v] = isGroup ? 1 : 0;
      var east = isGroup ? true : ra.int(100) < d.east_share;
      if (isGroup) { ra.int(100); }
      A.gate[v] = east ? 1 : 0;
      var same = ra.int(100) < BEHAVIOR.exit_same_gate_pct;
      A.exitNode[v] = (same === east) ? eastNode : westNode;
      A.budget[v] = idiv(td.budget * ra.range(SP.budget_pct[0], SP.budget_pct[1]), 100);
      var wr = ra.int(100);
      A.wants[v] = clamp(td.wants + (wr < 25 ? -1 : (wr < 75 ? 0 : 1)), 1, 3);
      for (var c = 0; c < NCAT; c++) {
        A.prefs[v * NCAT + c] = clamp(td.prefs[CATALOG.categories[c]] + ra.int(2 * SP.pref + 1) - SP.pref, 0, 100);
      }
      A.sens[v] = idiv(td.price_sens * ra.range(SP.sens_pct[0], SP.sens_pct[1]), 100);
      var patS = idiv(td.patience_min * 60 * ra.range(SP.patience_pct[0], SP.patience_pct[1]), 100);
      A.pat[v] = idiv(patS * self.patiencePct, 100 * TICK_S);          // ticks
      A.walk[v] = td.walk_cost;
      A.veg[v] = ra.int(1000) < VISITORS.vegetarian_pct * 10 ? 1 : 0;
      A.noalc[v] = ra.int(100) < td.no_alcohol_pct ? 1 : 0;
      var stayMin = isGroup ? BEHAVIOR.group_stay_min : idiv(td.stay_min * ra.range(SP.stay_pct[0], SP.stay_pct[1]), 100);
      if (isGroup) { ra.int(2); }
      A.stayEnd[v] = it[0] + idiv(stayMin * TICKS_PER_MIN * self.stayPct, 100);
      A.speed[v] = idiv(td.speed_dm * ra.range(SP.speed_pct[0], SP.speed_pct[1]), 100);
      A.lat[v] = ra.int(1000);
    }
    this.A = A;
    // 動態狀態
    this.vs = new Uint8Array(N);          // state
    this.vnode = new Int32Array(N);       // 目前（或最後）所在節點
    this.vto = new Int32Array(N);         // 走路中：下一個節點
    this.vseg = new Int32Array(N);        // 走路中：所在走道段；逗留：逗留的走道段
    this.vprog = new Int32Array(N);       // 走路中：離 vnode 的距離（公寸）
    this.vdest = new Int32Array(N);       // 目的節點
    this.vstall = new Int32Array(N);      // 目標攤位
    this.vitem = new Int32Array(N);       // 目標品項（攤位內 0/1）
    this.vwait = new Int32Array(N);       // 排隊已等 tick
    this.vlinger = new Int32Array(N);
    this.vlast = new Int32Array(N);       // 畫面用：最後買到東西的攤位（不影響模擬）
    this.vbought = new Uint8Array(N);
    this.vmask = new Int32Array(N);       // 買過的品項（全域索引的位元）
    this.vmiss = new Int32Array(N);       // 已經失望過的品項
    this.vcat = new Uint8Array(N * NCAT);
    this.vspent = new Int32Array(N);
    this.vsat = new Int32Array(N);
    this.vcrowd = new Int32Array(N);
    this.vrng = new Int32Array(N);
    for (v = 0; v < N; v++) {
      this.vrng[v] = streamSeed(seed, dh, P_CHOICE, A.key[v]);
      this.vsat[v] = BEHAVIOR.satisfaction.base10;
      this.vstall[v] = -1;
    }
    this.nextArrival = 0;
    this.active = [];
  };

  Sim.prototype.setupStats = function () {
    var ns = WORLD.segments.length;
    this.segOcc = new Int32Array(ns);
    this.segDen = new Int32Array(ns);
    this.segOverTicks = new Int32Array(ns);
    this.segMaxDen = new Int32Array(ns);
    this.fireBlocked = new Uint8Array(WORLD.fire_lanes.length);
    this.fireTicksTotal = 0;
    this.arrived = 0;
    this.left = 0;
    this.revenue = 0;
    this.soldTotal = 0;
    this.waitSum = 0;
    this.waitN = 0;
    this.satDoneSum = 0;
    this.satDoneN = 0;
    this.failedN = 0;
    this.renegedN = 0;
    this.crowdLeftN = 0;
  };

  Sim.prototype.event = function (type, extra) {
    var e = { tick: this.tick, time: tickToTime(this.tick), type: type };
    if (extra) { for (var k in extra) { if (hasOwn(extra, k)) { e[k] = extra[k]; } } }
    this.events.push(e);
  };

  Sim.prototype.windowsOf = function (st) {
    if (!st.open || st.susUntil > this.tick) { return 0; }
    var n = Math.min(st.staff[this.slotIdx], st.winMax);
    return n + (st.second ? 1 : 0);
  };
  Sim.prototype.paused = function (st) {
    return !st.exempt && this.circuits[st.circuit].trippedUntil > this.tick;
  };
  Sim.prototype.accepting = function (st) {
    return st.open && st.susUntil <= this.tick && !st.closedQ;
  };

  // 讓一位在隊伍或窗口的遊客「買不成」
  Sim.prototype.fail = function (v) {
    this.failedN++;
    this.vsat[v] += BEHAVIOR.satisfaction.failed10;
    this.vs[v] = S_DECIDE;
    this.vstall[v] = -1;
  };

  // 清空一攤的隊伍和窗口（停業、不營業）
  Sim.prototype.dissolve = function (st, countFail) {
    var q = st.queue;
    for (var i = 0; i < q.length; i++) {
      if (countFail) { this.fail(q[i]); } else { this.vs[q[i]] = S_DECIDE; this.vstall[q[i]] = -1; }
    }
    st.queue = [];
    for (var w = 0; w < MAX_WIN; w++) {
      var win = st.wins[w];
      if (win.v >= 0) {
        st.stock[win.k] += 1;           // 沒交出去的貨退回
        if (countFail) { this.fail(win.v); } else { this.vs[win.v] = S_DECIDE; this.vstall[win.v] = -1; }
        win.v = -1; win.rem = 0;
      }
    }
  };

  Sim.prototype.minutePhase = function () {
    var t = this.tick, self = this;
    if (t % TICKS_PER_SLOT === 0) {
      this.slotIdx = idiv(t, TICKS_PER_SLOT);
      this.stalls.forEach(function (st) {
        var nowOpen = st.staff[self.slotIdx] > 0;
        if (st.open && !nowOpen) { self.dissolve(st, true); }
        st.open = nowOpen;
      });
    }
    var slot = this.slotIdx;
    this.stalls.forEach(function (st) {
      // 排定補貨、緊急補貨到貨
      st.restocks.forEach(function (r) {
        if (r.tick === t) { st.stock[r.k] += r.qty; st.stocked[r.k] += r.qty; self.event('restock', { slot: st.slot, item: st.items[r.k].id, qty: r.qty }); }
      });
      for (var p = 0; p < st.pending.length; p++) {
        var pe = st.pending[p];
        if (pe.tick === t) { st.stock[pe.k] += pe.qty; }
      }
      // 規則
      var second = false, closeQ = false;
      var stop = st.items.map(function () { return false; });
      st.rules.forEach(function (ru) {
        var c = ru.cond, ok;
        if (c.kind === 'queue') { ok = st.queue.length >= c.n; } else if (c.kind === 'time') { ok = t >= c.tick; } else { ok = st.stock[c.k] <= c.n; }
        ru.cur = ok;
        var a = ru.act;
        if (ok) {
          if (a.kind === 'second') { second = true; } else if (a.kind === 'close') { closeQ = true; } else if (a.kind === 'stop') { stop[a.k] = true; }
        }
        if (a.kind === 'emerg' && ok && !ru.prev && st.emergCount < COSTS.emergency_max) {
          st.emergCount++;
          var unit = cdiv(st.items[a.k].def.cost * COSTS.emergency_markup_pct, 100);
          var cost = unit * a.qty + COSTS.emergency_fee;
          st.emergencyCost += cost;
          st.emergencyQty += a.qty;
          st.stocked[a.k] += a.qty;
          self.money.cost_emergency += cost;
          var arrive = t + COSTS.emergency_delay_min * TICKS_PER_MIN;
          st.pending.push({ tick: arrive, k: a.k, qty: a.qty });
          self.event('emergency_restock', { slot: st.slot, item: st.items[a.k].id, qty: a.qty, arrive: tickToTime(arrive) });
        }
        ru.prev = ok;
      });
      if (second !== st.second) { self.event(second ? 'second_window_on' : 'second_window_off', { slot: st.slot }); st.second = second; }
      if (closeQ !== st.closedQ) { self.event(closeQ ? 'queue_closed' : 'queue_opened', { slot: st.slot }); st.closedQ = closeQ; }
      for (var k = 0; k < stop.length; k++) {
        if (stop[k] !== st.stopped[k]) { self.event(stop[k] ? 'item_stopped' : 'item_resumed', { slot: st.slot, item: st.items[k].id }); st.stopped[k] = stop[k]; }
      }
      if (st.second && st.open && st.susUntil <= t) {
        st.secondMin++;
        self.money.cost_second_window += COSTS.second_window_per_min;
      }
    });
    // 用電
    this.circuits.forEach(function (c, ci) {
      var load = 0;
      self.stalls.forEach(function (st) {
        if (st.circuit !== ci || !st.open || st.susUntil > t) { return; }
        var p = st.power + (st.second ? st.type.window_kw10 : 0);
        if (self.cold && st.hot) { p = cdiv(p * LIMITS.cold_power_pct, 100); }
        load += p;
      });
      c.load = load;
      if (c.trippedUntil === t) { self.event('power_restore', { circuit: c.def.id }); return; }   // 恢復後至少供電到下一分鐘
      if (c.trippedUntil < t && load > c.cap) {
        c.trippedUntil = t + LIMITS.trip_minutes * TICKS_PER_MIN;
        self.event('power_trip', { circuit: c.def.id, load_kw10: load, cap_kw10: c.cap });
      }
    });
    void slot;
  };

  Sim.prototype.servicePhase = function () {
    var t = this.tick;
    for (var si = 0; si < this.stalls.length; si++) {
      var st = this.stalls[si];
      if (!st.open || st.susUntil > t) { continue; }
      var paused = this.paused(st);
      var W = this.windowsOf(st);
      var w, win;
      if (!paused) {
        for (w = 0; w < MAX_WIN; w++) {
          win = st.wins[w];
          if (win.v >= 0) {
            win.rem--;
            if (win.rem <= 0) { this.complete(st, win); }
          }
        }
        for (w = 0; w < W; w++) {
          win = st.wins[w];
          while (win.v < 0 && st.queue.length > 0) {
            var v = st.queue.shift();
            var k = this.vitem[v];
            if (st.stopped[k] || st.stock[k] <= 0) { this.fail(v); continue; }
            st.stock[k]--;
            if (st.stock[k] === 0) { this.event('stockout', { slot: st.slot, item: st.items[k].id }); }
            win.v = v; win.k = k; win.rem = st.items[k].svc;
            this.vs[v] = S_SERVICE;
            // 等待的滿意度
            var ws = this.vwait[v] * TICK_S;
            var SA = BEHAVIOR.satisfaction;
            if (ws > SA.wait_free_s) { this.vsat[v] -= idiv((ws - SA.wait_free_s) * SA.wait_per_min10, 60); }
          }
        }
      }
      // 排隊中的人：等待時間＋放棄
      var q = st.queue;
      if (q.length > 0) {
        var Wn = Math.max(1, Math.min(st.staff[this.slotIdx], st.winMax) + (st.second ? 1 : 0));
        var rush = t >= this.rushFrom && t < this.rushTo;
        var keep = null;
        for (var p = 0; p < q.length; p++) {
          var vv = q[p];
          this.vwait[vv]++;
          var pat = this.A.pat[vv];
          if (rush) { pat = idiv(pat * BEHAVIOR.lighting_rush_pct, 100); }
          var leave = false;
          if (this.vwait[vv] > pat) {
            var remain = (idiv(p, Wn) + 1) * st.items[this.vitem[vv]].svc * TICK_S;
            var grace = Math.max(BEHAVIOR.renege_grace_s, idiv(pat * TICK_S * BEHAVIOR.renege_remain_pct, 100));
            if (remain > grace || this.vwait[vv] * 100 > pat * BEHAVIOR.renege_hard_pct) { leave = true; }
          }
          if (leave) {
            if (!keep) { keep = q.slice(0, p); }
            this.vsat[vv] += BEHAVIOR.satisfaction.renege10;
            this.renegedN++;
            this.vs[vv] = S_DECIDE;
            this.vstall[vv] = -1;
          } else if (keep) { keep.push(vv); }
        }
        if (keep) { st.queue = keep; }
      }
    }
  };

  Sim.prototype.complete = function (st, win) {
    var v = win.v, k = win.k, it = st.items[k], t = this.tick;
    var SA = BEHAVIOR.satisfaction;
    st.revenue += it.price;
    st.sold[k]++;
    this.revenue += it.price;
    this.soldTotal++;
    var bs = st.bys[this.slotIdx];
    bs.sold++;
    bs.waitSum += this.vwait[v];
    bs.waitN++;
    this.waitSum += this.vwait[v];
    this.waitN++;
    if (this.full) { this.tx.push([t, st.slot, it.id, it.price, v, VISITORS.types[this.A.type[v]].id, this.vwait[v]]); }
    // 滿意度
    var pref = this.prefEff(v, it.cat);
    var gain = this.vbought[v] === 0 ? SA.first10 : SA.more10;
    gain += (pref - 50) * SA.fit_mult;
    var pct = fdiv((it.def.ref - it.price) * 100, it.def.ref);
    gain += clamp(pct * SA.price_mult, SA.price_min10, SA.price_max10);
    this.vsat[v] += gain;
    this.vbought[v]++;
    this.vmask[v] |= (1 << it.g);
    this.vcat[v * NCAT + it.cat]++;
    this.vspent[v] += it.price;
    win.v = -1; win.rem = 0;
    // 逗留（吃東西）
    var r = LINGER[it.cat];
    this.vlinger[v] = r[0] + rngNext(this.vrng, v) % (r[1] - r[0] + 1);
    var segs = NODE_SEGS[st.node];
    this.vseg[v] = segs[rngNext(this.vrng, v) % segs.length];
    this.vnode[v] = st.node;
    this.vs[v] = S_LINGER;
    this.vlast[v] = st.idx;
    this.vstall[v] = -1;
  };

  Sim.prototype.prefEff = function (v, cat) {
    var n = this.vcat[v * NCAT + cat];
    var sat = CATALOG.categories[cat] === 'meal' ? BEHAVIOR.satiation_meal : BEHAVIOR.satiation;
    return this.A.prefs[v * NCAT + cat] - n * sat;
  };

  Sim.prototype.leave = function (v) {
    var dest = this.A.exitNode[v];
    this.vs[v] = S_LEAVE;
    this.vdest[v] = dest;
    if (this.vnode[v] === dest) { this.gone(v); return; }
    this.startEdge(v);
  };

  Sim.prototype.gone = function (v) {
    this.vs[v] = S_GONE;
    this.left++;
    this.finishSat(v);
  };

  Sim.prototype.finishSat = function (v) {
    if (this.vbought[v] === 0) { this.vsat[v] += BEHAVIOR.satisfaction.empty10; }
    this.vsat[v] = clamp(this.vsat[v], 0, 1000);
    this.satDoneSum += this.vsat[v];
    this.satDoneN++;
  };

  Sim.prototype.startEdge = function (v) {
    var a = this.vnode[v], b = NEXT[a * NN + this.vdest[v]];
    this.vto[v] = b;
    this.vseg[v] = EDGE_SEG[a * NN + b];
    this.vprog[v] = 0;
  };

  Sim.prototype.decide = function (v) {
    var t = this.tick, A = this.A, Bh = BEHAVIOR;
    if (this.vbought[v] >= A.wants[v] || t >= A.stayEnd[v]) { this.leave(v); return; }
    var node = this.vnode[v];
    var thr = Bh.utility_threshold + Bh.threshold_per_item * this.vbought[v];
    var ti = A.type[v];
    var family = VISITORS.types[ti].id === 'family';
    var budgetLeft = A.budget[v] - this.vspent[v];
    var patT = A.pat[v];
    if (t >= this.rushFrom && t < this.rushTo) { patT = idiv(patT * Bh.lighting_rush_pct, 100); }
    var patS = Math.max(1, patT * TICK_S);
    var best = -100000, bs = -1, bk = -1, missBest = -100000, missG = -1;
    var noiseSpan = 2 * Bh.noise + 1;
    for (var si = 0; si < this.stalls.length; si++) {
      var st = this.stalls[si];
      var noise0 = (rngNext(this.vrng, v) % noiseSpan) - Bh.noise;
      var noise1 = (rngNext(this.vrng, v) % noiseSpan) - Bh.noise;
      if (!this.accepting(st)) { continue; }
      var dist = DIST[node * NN + st.node];
      var distPen = idiv(dist * A.walk[v], 1000);
      var crowdPen = 0;
      var ps = PATH_SEGS[node * NN + st.node];
      for (var pi = 0; pi < ps.length; pi++) {
        var den = this.segDen[ps[pi]];
        if (den > Bh.crowd_from_pct) { crowdPen += idiv(den - Bh.crowd_from_pct, Bh.crowd_div); }
      }
      var W = this.windowsOf(st);
      var paused = this.paused(st);
      for (var k = 0; k < st.items.length; k++) {
        var it = st.items[k];
        if (this.vmask[v] & (1 << it.g)) { continue; }
        if (it.meat && A.veg[v]) { continue; }
        if (it.alcohol && A.noalc[v]) { continue; }
        if (it.price > budgetLeft) { continue; }
        var u = this.prefEff(v, it.cat) + (k === 0 ? noise0 : noise1) - distPen - crowdPen;
        if (st.hot) { u += this.hotBonus; }
        if (it.alcohol && t >= this.eveningFrom) { u += Bh.evening_alcohol_bonus; }
        if (family && st.kids) { u += Bh.kids_bonus; }
        var over = it.price - it.def.ref;
        if (over > 0) { u -= idiv(A.sens[v] * over, it.def.ref); } else if (over < 0) { u += Math.min(Bh.price_bonus_max, idiv(A.sens[v] * (-over), 2 * it.def.ref)); }
        if (st.stopped[k] || st.stock[k] <= 0) {
          if (u > missBest) { missBest = u; missG = it.g; }
          continue;
        }
        var estS;
        if (W <= 0 || paused) {
          var tripLeft = paused ? (this.circuits[st.circuit].trippedUntil - t) * TICK_S : 0;
          estS = tripLeft + (st.queue.length + 1) * it.svc * TICK_S;
        } else {
          estS = (idiv(st.queue.length, W) + 1) * it.svc * TICK_S;
        }
        if (estS > patS) { continue; }
        u -= idiv(estS * Bh.wait_weight, patS);
        if (u > best) { best = u; bs = si; bk = k; }
      }
    }
    if (missG >= 0 && missBest >= thr && missBest > best && !(this.vmiss[v] & (1 << missG))) {
      this.vmiss[v] |= (1 << missG);
      this.vsat[v] += Bh.satisfaction.missed10;
    }
    if (bs < 0 || best < thr) { this.leave(v); return; }
    this.vstall[v] = bs;
    this.vitem[v] = bk;
    var target = this.stalls[bs].node;
    this.vdest[v] = target;
    if (node === target) { this.join(v); return; }
    this.vs[v] = S_WALK;
    this.startEdge(v);
  };

  Sim.prototype.join = function (v) {
    var st = this.stalls[this.vstall[v]];
    var k = this.vitem[v];
    if (!this.accepting(st) || st.stopped[k] || st.stock[k] <= 0) {
      this.vs[v] = S_DECIDE;
      this.vstall[v] = -1;
      this.decideGuard(v);
      return;
    }
    st.queue.push(v);
    this.vs[v] = S_QUEUE;
    this.vwait[v] = 0;
  };

  // 到了攤位前發現不能排，再決定一次（同一 tick 最多一次，避免來回）
  Sim.prototype.decideGuard = function (v) {
    var st0 = this.vs[v];
    void st0;
    this.decide(v);
    if (this.vs[v] === S_DECIDE) { this.leave(v); }
  };

  Sim.prototype.visitorPhase = function () {
    var t = this.tick, A = this.A;
    var act = this.active;
    var keep = [];
    var Bh = BEHAVIOR;
    for (var i = 0; i < act.length; i++) {
      var v = act[i];
      var s = this.vs[v];
      if (s === S_WALK || s === S_LEAVE) {
        var seg = this.vseg[v];
        var den = this.segDen[seg];
        this.crowdCheck(v, den);
        if (this.vs[v] === S_WALK || this.vs[v] === S_LEAVE) {
          var sp = A.speed[v];
          if (den > Bh.walk_slow_from_pct) {
            sp = idiv(sp * Math.max(Bh.walk_min_pct, 100 - idiv((den - Bh.walk_slow_from_pct) * Bh.walk_slow_per_pct10, 10)), 100);
          }
          this.vprog[v] += Math.max(1, sp);
          if (this.vprog[v] >= SEG_LEN[seg]) {
            this.vnode[v] = this.vto[v];
            this.vprog[v] = 0;
            if (this.vnode[v] === this.vdest[v]) {
              if (this.vs[v] === S_LEAVE) { this.gone(v); } else { this.join(v); }
            } else {
              this.startEdge(v);
            }
          }
        }
      } else if (s === S_LINGER) {
        this.crowdCheck(v, this.segDen[this.vseg[v]]);
        if (this.vs[v] === S_LINGER) {
          this.vlinger[v]--;
          if (this.vlinger[v] <= 0) { this.vs[v] = S_DECIDE; this.decide(v); }
        }
      } else if (s === S_DECIDE) {
        this.decide(v);
      }
      if (this.vs[v] !== S_GONE) { keep.push(v); }
    }
    this.active = keep;
    void t;
  };

  Sim.prototype.crowdCheck = function (v, den) {
    if (den <= 100) { return; }
    this.vcrowd[v]++;
    if (this.vcrowd[v] % TICKS_PER_MIN === 0) { this.vsat[v] += BEHAVIOR.satisfaction.crowd_per_min10; }
    if (this.vcrowd[v] >= BEHAVIOR.crowd_leave_min * TICKS_PER_MIN && this.vs[v] !== S_LEAVE) {
      this.crowdLeftN++;
      var wasWalking = this.vs[v] === S_WALK;
      var dest = this.A.exitNode[v];
      this.vs[v] = S_LEAVE;
      this.vdest[v] = dest;
      this.vstall[v] = -1;
      if (wasWalking) {
        // 走在走道段上：如果目前方向是遠離出口，就調頭
        var a = this.vnode[v], b = this.vto[v];
        if (DIST[b * NN + dest] > DIST[a * NN + dest]) {
          this.vprog[v] = SEG_LEN[this.vseg[v]] - this.vprog[v];
          this.vnode[v] = b; this.vto[v] = a;
        }
      } else if (this.vnode[v] === dest) {
        this.gone(v);
      } else {
        this.startEdge(v);
      }
    }
  };

  Sim.prototype.statsPhase = function () {
    var t = this.tick, self = this;
    var occ = this.segOcc;
    var ns = occ.length, i;
    for (i = 0; i < ns; i++) { occ[i] = 0; }
    var act = this.active;
    for (i = 0; i < act.length; i++) {
      var v = act[i], s = this.vs[v];
      // 走道上的人數（百分之一人）：走路的人算 1 人；站在走道邊吃東西的人算 linger_density_pct%
      if (s === S_WALK || s === S_LEAVE) { occ[this.vseg[v]] += 100; } else if (s === S_LINGER) { occ[this.vseg[v]] += BEHAVIOR.linger_density_pct; }
    }
    for (i = 0; i < this.fireBlocked.length; i++) { this.fireBlocked[i] = 0; }
    var slot = this.slotIdx;
    var anyFire = false;
    this.stalls.forEach(function (st) {
      var qn = st.queue.length;
      var ov = qn > st.laneCap ? qn - st.laneCap : 0;
      st.overflow = ov;
      var bs = st.bys[slot];
      if (qn > bs.maxQ) { bs.maxQ = qn; }
      if (ov > bs.ovMax) { bs.ovMax = ov; }
      if (ov > 0 && st.spillSeg >= 0) { occ[st.spillSeg] += ov * 100; }
      if (ov > 0 && st.spillFire >= 0) {
        self.fireBlocked[st.spillFire] = 1;
        anyFire = true;
        if (!st.fireOn) { self.event('fire_block', { slot: st.slot, lane: WORLD.fire_lanes[st.spillFire].id }); }
        st.fireOn = true;
        st.fireTicks++;
        if (st.fireTicks > LIMITS.fire_block_limit_min * TICKS_PER_MIN) {
          st.fireTicks = 0;
          st.fireOn = false;
          self.event('fire_clear', { slot: st.slot, lane: WORLD.fire_lanes[st.spillFire].id });
          st.susUntil = t + LIMITS.suspend_minutes * TICKS_PER_MIN;
          self.event('stall_suspended', { slot: st.slot, until: tickToTime(st.susUntil) });
          self.dissolve(st, true);
          st.overflow = 0;
        }
      } else {
        if (st.fireOn) { self.event('fire_clear', { slot: st.slot, lane: WORLD.fire_lanes[st.spillFire].id }); }
        st.fireOn = false;
      }
      if (st.open) {
        var so = false;
        for (var k = 0; k < st.stock.length; k++) { if (st.stock[k] <= 0) { so = true; } }
        if (so) { st.stockoutTicks++; bs.soTicks++; }
        if (st.susUntil > t) { st.susTicks++; }
        if (self.paused(st)) { st.tripTicks++; }
      }
    });
    if (anyFire) { this.fireTicksTotal++; }
    for (i = 0; i < ns; i++) {
      var d = idiv(occ[i], SEG_CAP[i]);
      this.segDen[i] = d;
      if (d > this.segMaxDen[i]) { this.segMaxDen[i] = d; }
      if (d > 100) { this.segOverTicks[i]++; }
    }
  };

  Sim.prototype.arrivalPhase = function () {
    var t = this.tick, A = this.A;
    while (this.nextArrival < this.N && A.arr[this.nextArrival] === t) {
      var v = this.nextArrival++;
      this.vnode[v] = NODE_INDEX[WORLD.entrances[A.gate[v]].node];
      // 進場後先逛一下（在入口的那一段走道上），之後才決定要買什麼
      var br = BEHAVIOR.browse_ticks;
      this.vs[v] = S_LINGER;
      this.vlinger[v] = br[0] + rngNext(this.vrng, v) % (br[1] - br[0] + 1);
      this.vseg[v] = NODE_SEGS[this.vnode[v]][0];
      this.vlast[v] = -1;
      this.active.push(v);
      this.arrived++;
    }
  };

  Sim.prototype.step = function (n) {
    if (n === undefined) { n = 1; }
    while (n > 0 && !this.done) {
      this.arrivalPhase();
      this.resumePhase();
      if (this.tick % TICKS_PER_MIN === 0) { this.minutePhase(); }
      this.servicePhase();
      this.visitorPhase();
      this.statsPhase();
      this.tick++;
      n--;
      if (this.tick >= TICKS) { this.finish(); }
    }
    return this;
  };

  Sim.prototype.resumePhase = function () {
    for (var i = 0; i < this.stalls.length; i++) {
      if (this.stalls[i].susUntil === this.tick) { this.event('stall_resumed', { slot: this.stalls[i].slot }); }
    }
  };

  Sim.prototype.finish = function () {
    this.done = true;
    // 22:00 還在做的那一份沒有交出去：貨退回（之後算報廢）
    for (var s = 0; s < this.stalls.length; s++) {
      var wins = this.stalls[s].wins;
      for (var w = 0; w < wins.length; w++) { if (wins[w].v >= 0) { this.stalls[s].stock[wins[w].k] += 1; wins[w].v = -1; wins[w].rem = 0; } }
    }
    // 22:00 收攤：還在場的人結算滿意度
    var act = this.active;
    this.remaining = 0;
    for (var i = 0; i < act.length; i++) {
      var v = act[i];
      if (this.vs[v] !== S_GONE) { this.remaining++; this.finishSat(v); }
    }
  };

  Sim.prototype.result = function () {
    if (!this.done) { throw new Error('模擬還沒跑完（tick ' + this.tick + ' / ' + TICKS + '）：先 step 到 done 再取 result()'); }
    if (this._result) { return this._result; }
    var self = this;
    var A = this.A;
    var dec = this.decision;
    var money = { revenue: this.revenue, cost_equipment: 0, cost_staff: 0, cost_stock: 0, cost_restock: 0,
      cost_emergency: this.money.cost_emergency, cost_second_window: this.money.cost_second_window, cost_total: 0, planned_cost: 0, profit: 0 };
    var parts = plannedParts(dec);
    money.cost_equipment = parts.equipment;
    money.cost_staff = parts.staff;
    money.cost_stock = parts.stock;
    money.cost_restock = parts.restock;
    money.planned_cost = parts.equipment + parts.staff + parts.stock + parts.restock;
    money.cost_total = money.planned_cost + money.cost_emergency + money.cost_second_window;
    money.profit = money.revenue - money.cost_total;

    var wasteTotal = 0, stockedTotal = 0;
    var stalls = this.stalls.map(function (st) {
      var sold = {}, waste = {};
      st.items.forEach(function (it, k) {
        sold[it.id] = st.sold[k];
        // 收攤時剩下的貨（含還沒到的緊急補貨）全部報廢
        var w = st.stock[k];
        for (var p = 0; p < st.pending.length; p++) { if (st.pending[p].k === k && st.pending[p].tick >= TICKS) { w += st.pending[p].qty; } }
        waste[it.id] = w;
        wasteTotal += w;
        stockedTotal += st.stocked[k];
      });
      return {
        slot: st.slot, type: st.type.id, revenue: st.revenue, sold: sold, waste: waste,
        stockout_min: rdiv(st.stockoutTicks, TICKS_PER_MIN), suspended_min: rdiv(st.susTicks, TICKS_PER_MIN),
        tripped_min: rdiv(st.tripTicks, TICKS_PER_MIN), second_window_min: st.secondMin,
        emergency_restocks: st.emergCount,
        by_slot: st.bys.map(function (b) {
          return { sold: b.sold, avg_wait_s: b.waitN ? rdiv(b.waitSum * TICK_S, b.waitN) : 0, max_queue: b.maxQ, overflow_max: b.ovMax,
            stockout_min: rdiv(b.soTicks, TICKS_PER_MIN) };
        })
      };
    });
    var overTicks = 0;
    var segments = WORLD.segments.map(function (s, i) {
      overTicks += self.segOverTicks[i];
      return { id: s.id, overcrowd_min: rdiv(self.segOverTicks[i], TICKS_PER_MIN), max_density_pct: self.segMaxDen[i] };
    });
    var fireTicks = this.fireTicksTotal;
    var safety = { fire_block_min: rdiv(fireTicks, TICKS_PER_MIN), overcrowd_min: rdiv(overTicks, TICKS_PER_MIN),
      fire_block_ticks: fireTicks, overcrowd_ticks: overTicks };

    var byType = {};
    var tSum = VISITORS.types.map(function () { return 0; }), tN = VISITORS.types.map(function () { return 0; });
    var boughtAny = 0;
    for (var v = 0; v < this.nextArrival; v++) {
      tSum[A.type[v]] += this.vsat[v];
      tN[A.type[v]]++;
      if (this.vbought[v] > 0) { boughtAny++; }
    }
    VISITORS.types.forEach(function (t, i) { byType[t.id] = { arrived: tN[i], avg_satisfaction10: tN[i] ? rdiv(tSum[i], tN[i]) : 0 }; });
    var avgSat = this.satDoneN ? rdiv(this.satDoneSum, this.satDoneN) : 0;
    var visitors = { arrived: this.arrived, left: this.left, remaining_at_close: this.remaining, bought_any: boughtAny,
      left_empty: this.arrived - boughtAny, failed_purchases: this.failedN, reneged: this.renegedN, left_by_crowd: this.crowdLeftN,
      avg_satisfaction10: avgSat,
      avg_wait_s: this.waitN ? rdiv(this.waitSum * TICK_S, this.waitN) : 0, sold: this.soldTotal, by_type: byType };

    var par = this.parRequired ? { base_profit: this.day.par.base_profit, ref_profit: this.day.par.ref_profit } : { base_profit: 0, ref_profit: 0 };
    var W10 = SCORING.weights10;
    var profit10 = 0;
    var span = par.ref_profit - par.base_profit;
    if (span > 0 && money.profit > par.base_profit) {
      profit10 = Math.min(W10.profit, idiv(W10.profit * (money.profit - par.base_profit), span));
    }
    var satisfaction10 = rdiv(W10.satisfaction * avgSat, 1000);
    var pen = fireTicks * SCORING.safety_fire_weight + overTicks;
    var full = SCORING.safety_full_minutes * TICKS_PER_MIN;
    var safety10 = W10.safety - rdiv(W10.safety * Math.min(pen, full), full);
    var waste10 = 0;                       // 整晚沒有進任何貨：不浪費這一項是 0 分（《計分方式》第 1 節），不然「什麼都不賣」也拿滿分
    if (stockedTotal > 0) {
      var lost = rdiv(W10.waste * 100 * wasteTotal, stockedTotal * SCORING.waste_full_pct);
      waste10 = W10.waste - Math.min(W10.waste, lost);
    }
    var score = { total10: profit10 + satisfaction10 + safety10 + waste10, profit10: profit10, satisfaction10: satisfaction10, safety10: safety10, waste10: waste10 };

    var result = {
      version: VERSION, round: ROUND, day_id: this.day.id, seed: this.seed,
      score: score, money: money, par: par, visitors: visitors, stalls: stalls, segments: segments, safety: safety,
      waste: { units: wasteTotal, stocked: stockedTotal },
      events: this.events
    };
    if (this.full) {
      result.transactions = { columns: ['tick', 'slot', 'item', 'price', 'visitor', 'type', 'wait_ticks'], rows: this.tx };
    }
    result.hash = hashResult(result);
    this._result = result;
    return result;
  };

  // 到場遊客的屬性（和決策檔無關；共同亂數的檢查用）
  Sim.prototype.population = function () {
    var A = this.A, out = [];
    for (var v = 0; v < this.N; v++) {
      var prefs = [];
      for (var c = 0; c < NCAT; c++) { prefs.push(A.prefs[v * NCAT + c]); }
      out.push({ id: v, tick: A.arr[v], type: VISITORS.types[A.type[v]].id, gate: WORLD.entrances[A.gate[v]].id, group: A.group[v] === 1,
        budget: A.budget[v], wants: A.wants[v], prefs: prefs, price_sens: A.sens[v], patience_ticks: A.pat[v], vegetarian: A.veg[v] === 1,
        no_alcohol: A.noalc[v] === 1, stay_until: A.stayEnd[v], speed_dm: A.speed[v] });
    }
    return out;
  };

  // 畫面用的狀態（不影響模擬）
  Sim.prototype.view = function () {
    var N = this.N, A = this.A;
    if (!this._view) {
      this._view = {
        tick: 0, time: '',
        visitors: { n: 0, id: new Int32Array(N), x: new Int32Array(N), y: new Int32Array(N), state: new Uint8Array(N), type: new Uint8Array(N) },
        stalls: [], segments: [], fire_lanes: [], circuits: [], totals: {}
      };
    }
    var vw = this._view;
    var t = Math.min(this.tick, TICKS - 1);
    vw.tick = this.tick;
    vw.time = tickToTime(this.tick);
    var V = vw.visitors, n = 0, self = this;
    // 隊伍裡的位置
    var qpos = {};
    this.stalls.forEach(function (st) {
      st.queue.forEach(function (v, p) { qpos[v] = [st.idx, p]; });
    });
    var act = this.active;
    for (var i = 0; i < act.length; i++) {
      var v = act[i], s = this.vs[v];
      if (s === S_GONE || s === S_NONE) { continue; }
      var xy = this.posOf(v, s, qpos[v]);
      V.id[n] = v; V.x[n] = xy[0]; V.y[n] = xy[1]; V.state[n] = (s === S_LINGER && this.vlast[v] < 0) ? 0 : VIEW_STATE[s]; V.type[n] = A.type[v];
      n++;
    }
    V.n = n;
    vw.stalls = this.stalls.map(function (st) {
      var stock = {}, out = [];
      st.items.forEach(function (it, k) { stock[it.id] = st.stock[k]; if (st.stock[k] <= 0) { out.push(it.id); } });
      return { slot: st.slot, open: st.open && st.susUntil <= t, suspended: st.susUntil > t, tripped: self.paused(st),
        queue_len: st.queue.length, overflow: st.overflow, queue_closed: st.closedQ, second_window: st.second, stock: stock, stock_out: out };
    });
    vw.segments = WORLD.segments.map(function (s, si) { return { id: s.id, density_pct: self.segDen[si] }; });
    vw.fire_lanes = WORLD.fire_lanes.map(function (f, fi) { return { id: f.id, blocked: self.fireBlocked[fi] === 1 }; });
    vw.circuits = this.circuits.map(function (c) { return { id: c.def.id, load_kw10: c.load, cap_kw10: c.cap, tripped: c.trippedUntil > t }; });
    var curSat = this.satDoneSum, curN = this.satDoneN;
    vw.totals = { revenue: this.revenue, sold: this.soldTotal, arrived: this.arrived, left: this.left,
      avg_wait_s: this.waitN ? rdiv(this.waitSum * TICK_S, this.waitN) : 0, avg_satisfaction10: curN ? rdiv(curSat, curN) : 0 };
    return vw;
  };

  function lerp(a, b, num, den) { return a + fdiv((b - a) * num, den); }
  function dm(m) { return (m * 10 + 0.5) | 0; }      // 公尺（可能有小數）→ 公寸整數；只給畫面用的非負座標
  function rectLateral(rect, v) {     // 在長方形窄邊方向的固定位置（公寸），由編號決定
    var horiz = rect.w >= rect.h;
    var span = (horiz ? rect.h : rect.w) * 10 - 20;
    var off = 10 + ((v * 7919) % Math.max(1, span));
    return horiz ? rect.y * 10 + off : rect.x * 10 + off;
  }
  Sim.prototype.posOf = function (v, s, qp) {
    var seg, rect, horiz;
    if (s === S_WALK || s === S_LEAVE) {
      seg = this.vseg[v];
      var a = this.vnode[v], b = this.vto[v];
      var L = SEG_LEN[seg];
      var x = lerp(NODE_X[a], NODE_X[b], this.vprog[v], L), y = lerp(NODE_Y[a], NODE_Y[b], this.vprog[v], L);
      rect = WORLD.segments[seg].rect;
      horiz = rect.w >= rect.h;
      if (horiz) { y = rectLateral(rect, v); } else { x = rectLateral(rect, v); }
      return [x, y];
    }
    if (s === S_LINGER && this.vlast[v] < 0) {
      // 剛進場在逛：在入口那一段走道上，位置由編號決定
      rect = WORLD.segments[this.vseg[v]].rect;
      horiz = rect.w >= rect.h;
      var along = (v * 104729) % Math.max(1, (horiz ? rect.w : rect.h) * 10);
      return horiz ? [rect.x * 10 + along, rectLateral(rect, v)] : [rectLateral(rect, v), rect.y * 10 + along];
    }
    if (s === S_LINGER) {
      // 站著吃東西：站在走道邊（北排的攤位站北緣、南排站南緣，往內 0.3–1.6 公尺），在剛買的攤位左右 1.2–6 公尺。
      // 位置只由編號決定，固定不動（畫面用，不影響模擬）。
      var lst = this.stalls[this.vlast[v]];
      var hh = (v * 40503 + 12345) % 65536;
      var band = 3 + hh % 14;                                  // 0.3–1.6 公尺（公寸）
      var side = (hh >> 4) % 2 === 0 ? -1 : 1;
      var off = 12 + ((v * 7919) % 49);                        // 1.2–6.0 公尺
      var sx = dm(lst.def.window.x) + side * off;
      var aisle = WORLD.segments[this.vseg[v]].rect;
      var ly = lst.def.row === 'north' ? aisle.y * 10 + band : (aisle.y + aisle.h) * 10 - band;
      return [clamp(sx, 4, WORLD.size.w * 10 - 4), ly];
    }
    if (s === S_SERVICE) {
      var st0 = this.stalls[this.vstall[v] >= 0 ? this.vstall[v] : 0];
      for (var si = 0; si < this.stalls.length; si++) {
        var w = this.stalls[si].wins;
        for (var k = 0; k < w.length; k++) { if (w[k].v === v) { st0 = this.stalls[si]; } }
      }
      return [dm(st0.def.window.x), dm(st0.def.window.y)];
    }
    if (s === S_QUEUE && qp) {
      var st = this.stalls[qp[0]], p = qp[1];
      var path = st.lane.path;
      if (p < st.laneCap) {
        var x0 = dm(path[0][0]), y0 = dm(path[0][1]), x1 = dm(path[path.length - 1][0]), y1 = dm(path[path.length - 1][1]);
        return [lerp(x0, x1, 2 * p + 1, 2 * st.laneCap), lerp(y0, y1, 2 * p + 1, 2 * st.laneCap)];
      }
      var o = p - st.laneCap;
      var spill = st.spillFire >= 0 ? WORLD.fire_lanes[st.spillFire].rect : WORLD.segments[st.spillSeg].rect;
      var end = path[path.length - 1];
      if (st.spillFire >= 0) {
        // 消防通道：從走道往北排
        var cols = Math.max(1, idiv(spill.w * 10, 8));
        return [spill.x * 10 + 4 + (o % cols) * 8, (spill.y + spill.h) * 10 - 4 - idiv(o, cols) * 8];
      }
      var north = st.def.row === 'north';
      var dirY = north ? 1 : -1;
      var ex = dm(end[0]), ey = dm(end[1]);
      var cx = clamp(ex, spill.x * 10 + 4, (spill.x + spill.w) * 10 - 4);
      var row = idiv(o, 6), col = o % 6;
      return [clamp(cx + (col - 3) * 7, spill.x * 10 + 4, (spill.x + spill.w) * 10 - 4), ey + dirY * (10 + row * 7)];
    }
    return [NODE_X[this.vnode[v]], NODE_Y[this.vnode[v]]];
  };

  // ───────────────────────── 對外 API ─────────────────────────
  function create(decision, day, seed, opts) {
    var sim = new Sim(decision, day, seed, opts);
    return {
      get tick() { return sim.tick; },
      get ticks() { return sim.ticks; },
      get done() { return sim.done; },
      step: function (n) { sim.step(n); return this; },
      view: function () { return sim.view(); },
      result: function () { return sim.result(); },
      population: function () { return sim.population(); }
    };
  }

  function run(decision, day, seed, opts) {
    var sim = new Sim(decision, day, seed, opts);
    sim.step(TICKS);
    return sim.result();
  }

  function computePar(day, baseline) {
    checkDay(day);
    var sum = 0;
    OFFICIAL_SEEDS.forEach(function (s) {
      var sim = new Sim(baseline, day, s, { log: 'summary', _noPar: true });
      sim.step(TICKS);
      sum += sim.result().money.profit;
    });
    var base = fdiv(sum, OFFICIAL_SEEDS.length);
    return { base_profit: base, ref_profit: base + SCORING.ref_headroom_per_visitor * expectedVisitors(day) };
  }

  function scoreRound(dayScores10) {
    if (!Array.isArray(dayScores10) || dayScores10.length === 0) { throw new Error('scoreRound：要給每一天的分數（十分之一分的整數陣列）'); }
    var sum = 0, min = dayScores10[0];
    dayScores10.forEach(function (x) {
      if (!isInt(x)) { throw new Error('scoreRound：分數要是整數（十分之一分）'); }
      sum += x;
      if (x < min) { min = x; }
    });
    var n = dayScores10.length;
    return rdiv(SCORING.round_mean_pct * sum + SCORING.round_min_pct * n * min, 100 * n);
  }

  // 幾個整數（例如 5 個種子的十分之一分）的平均，四捨五入（.5 進位）
  function mean10(list) {
    if (!Array.isArray(list) || list.length === 0) { throw new Error('mean10：要給至少一個整數'); }
    var sum = 0;
    list.forEach(function (x) { if (!isInt(x)) { throw new Error('mean10：每個值都要是整數'); } sum += x; });
    return rdiv(sum, list.length);
  }

  return {
    VERSION: VERSION,
    ROUND: ROUND,
    OFFICIAL_SEEDS: OFFICIAL_SEEDS,
    WORLD: WORLD,
    CATALOG: CATALOG,
    VISITORS: VISITORS,
    BEHAVIOR: BEHAVIOR,
    COSTS: COSTS,
    LIMITS: LIMITS,
    SCORING: SCORING,
    ENUMS: ENUMS,
    DAY_RANGES: DAY_RANGES,
    DAYMODEL: DAYMODEL,
    validate: validate,
    precheck: precheck,
    makeDay: makeDay,
    computePar: computePar,
    expectedVisitors: expectedVisitors,
    run: run,
    create: create,
    scoreRound: scoreRound,
    mean10: mean10,
    sha256: sha256,
    stableStringify: stableStringify,
    hashResult: hashResult,
    timeToTick: timeToTick,
    tickToTime: tickToTime
  };
}));
