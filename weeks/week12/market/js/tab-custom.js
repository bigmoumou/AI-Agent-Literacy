(() => {
  "use strict";

  const app = window.MarketApp;
  const { t, state } = app;
  const intFmt = new Intl.NumberFormat("zh-TW");

  const SVG_NS = "http://www.w3.org/2000/svg";

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined) node.textContent = String(text);
    return node;
  }

  function parseHHMM(str) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || "").trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  function formatHHMM(totalMin) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function getSimConstants() {
    const sim = window.MarketSim;
    const ranges = sim?.DAY_RANGES || {};
    const worldTime = sim?.WORLD?.time || {};
    const seeds = Array.isArray(sim?.OFFICIAL_SEEDS) && sim.OFFICIAL_SEEDS.length
      ? sim.OFFICIAL_SEEDS.slice()
      : [1201];
    const weights10 = sim?.SCORING?.weights10 || {
      profit: 400, satisfaction: 300, safety: 200, waste: 100,
    };
    const openMin = parseHHMM(worldTime.open) ?? 16 * 60;
    const closeMin = parseHHMM(worldTime.close) ?? 22 * 60;
    const slotMin = worldTime.slot_minutes || 30;
    const slots = worldTime.slots || Math.max(1, Math.round((closeMin - openMin) / slotMin));
    const lightRange = ranges.lighting || ["17:30", "19:00"];
    const lightStart = parseHHMM(lightRange[0]) ?? 17 * 60 + 30;
    const lightEnd = parseHHMM(lightRange[1]) ?? 19 * 60;
    const lightingOptions = [];
    for (let m = lightStart; m <= lightEnd; m += slotMin) {
      lightingOptions.push(formatHHMM(m));
    }
    const groupAtRange = Array.isArray(ranges.group_at) ? ranges.group_at : null;
    const groupMin = (groupAtRange && parseHHMM(groupAtRange[0])) ?? openMin;
    const groupMax = (groupAtRange && parseHHMM(groupAtRange[1])) ?? Math.max(openMin, closeMin - 30);
    return {
      ranges: {
        temp_c: ranges.temp_c || [2, 16],
        rain_mm: ranges.rain_mm || [0, 12],
        crowd_pct: ranges.crowd_pct || [50, 160],
        group_size: ranges.group_size || [20, 150],
      },
      lightingOptions,
      seeds,
      weights10,
      openMin,
      closeMin,
      slotMin,
      slots,
      groupMin,
      groupMax,
    };
  }

  function defaultParams(cfg) {
    const pickLighting = cfg.lightingOptions.includes("18:30")
      ? "18:30"
      : cfg.lightingOptions[Math.floor(cfg.lightingOptions.length / 2)] || "18:30";
    return {
      temp_c: clamp(12, cfg.ranges.temp_c[0], cfg.ranges.temp_c[1]),
      rain_mm: clamp(0, cfg.ranges.rain_mm[0], cfg.ranges.rain_mm[1]),
      crowd_pct: clamp(100, cfg.ranges.crowd_pct[0], cfg.ranges.crowd_pct[1]),
      lighting: pickLighting,
      weekday: 6,
      hasGroup: false,
      groupAt: formatHHMM(clamp(19 * 60, cfg.groupMin, cfg.groupMax)),
      groupSize: clamp(60, cfg.ranges.group_size[0], cfg.ranges.group_size[1]),
      seedMode: String(cfg.seeds[0]),
    };
  }

  function formatTenths(v10) {
    return (v10 / 10).toFixed(1);
  }

  function formatSeconds(sec) {
    const s = Math.round(sec);
    if (s < 60) return t("custom.unitSeconds", { value: s });
    return t("custom.unitMinSec", { min: Math.floor(s / 60), sec: s % 60 });
  }

  function sumObjValues(obj) {
    if (!obj) return 0;
    let total = 0;
    for (const v of Object.values(obj)) total += Number(v) || 0;
    return total;
  }

  function scenarioTag(params) {
    const groupText = params.hasGroup
      ? t("custom.scenarioGroupOn", { at: params.groupAt, size: params.groupSize })
      : t("custom.scenarioGroupOff");
    return t("custom.scenarioTag", {
      weekday: t("custom.weekdayShort." + params.weekday),
      temp: params.temp_c,
      rain: params.rain_mm,
      crowd: params.crowd_pct,
      lighting: params.lighting,
      group: groupText,
    });
  }

  function buildDayObject(params) {
    const sim = window.MarketSim;
    const gPart = params.hasGroup
      ? "-g" + params.groupAt.replace(":", "") + "x" + params.groupSize
      : "";
    const id = "custom-w" + params.weekday + "-t" + params.temp_c + "-r" + params.rain_mm
      + "-c" + params.crowd_pct + "-l" + params.lighting.replace(":", "") + gPart;
    const label = t("custom.dayLabel", {
      weekday: t("custom.weekdayShort." + params.weekday),
      temp: params.temp_c,
    });
    return sim.makeDay({
      id,
      label,
      weekday: params.weekday,
      temp_c: params.temp_c,
      rain_mm: params.rain_mm,
      crowd_pct: params.crowd_pct,
      lighting: params.lighting,
      group: params.hasGroup ? { at: params.groupAt, size: params.groupSize } : null,
    });
  }

  function stallTypeName(typeId) {
    const types = window.MarketSim?.CATALOG?.types || [];
    const found = types.find(item => item.id === typeId);
    return found ? found.name : typeId;
  }

  function summarizeResults(results, day, params, seedLabel) {
    const n = results.length;
    const avg = fn => results.reduce((acc, r) => acc + fn(r), 0) / n;

    const score = {
      total10: Math.round(avg(r => r.score.total10)),
      profit10: Math.round(avg(r => r.score.profit10)),
      satisfaction10: Math.round(avg(r => r.score.satisfaction10)),
      safety10: Math.round(avg(r => r.score.safety10)),
      waste10: Math.round(avg(r => r.score.waste10)),
    };
    const profit = Math.round(avg(r => r.money.profit));
    const par = day.par || results[0].par || { base_profit: 0, ref_profit: 0 };
    const arrived = Math.round(avg(r => r.visitors.arrived));
    const avgWaitS = Math.round(avg(r => r.visitors.avg_wait_s));
    const avgSat10 = Math.round(avg(r => r.visitors.avg_satisfaction10));

    const countEvents = type => avg(r => (r.events || []).filter(e => e.type === type).length);
    const powerTrips = Math.round(countEvents("power_trip") * 10) / 10;
    const suspensions = Math.round(countEvents("stall_suspended") * 10) / 10;
    const stockoutMin = Math.round(avg(r =>
      (r.stalls || []).reduce((acc, s) => acc + (s.stockout_min || 0), 0)
    ));
    const fireBlockMin = Math.round(avg(r => r.safety?.fire_block_min || 0));
    const overcrowdMin = Math.round(avg(r => r.safety?.overcrowd_min || 0));

    const baseStalls = results[0].stalls || [];
    const stalls = baseStalls.map((s0, idx) => {
      const sold = Math.round(avg(r => sumObjValues(r.stalls[idx]?.sold)));
      const waste = Math.round(avg(r => sumObjValues(r.stalls[idx]?.waste)));
      const revenue = Math.round(avg(r => r.stalls[idx]?.revenue || 0));
      const sStockout = Math.round(avg(r => r.stalls[idx]?.stockout_min || 0));
      const sSuspended = Math.round(avg(r => r.stalls[idx]?.suspended_min || 0));
      const maxQueue = Math.round(avg(r => {
        const bySlot = r.stalls[idx]?.by_slot || [];
        return bySlot.reduce((m, slot) => Math.max(m, slot.max_queue || 0), 0);
      }));
      return {
        slot: s0.slot,
        type: s0.type,
        typeName: stallTypeName(s0.type),
        sold,
        revenue,
        stockoutMin: sStockout,
        waste,
        suspendedMin: sSuspended,
        maxQueue,
      };
    });

    return {
      day,
      params: { ...params },
      tag: scenarioTag(params),
      seedLabel,
      seedCount: n,
      score,
      profit,
      par,
      arrived,
      avgWaitS,
      avgSat10,
      events: { powerTrips, suspensions, stockoutMin, fireBlockMin, overcrowdMin },
      stalls,
    };
  }

  function formatCount(val, isAvg) {
    if (!isAvg || Number.isInteger(val)) return intFmt.format(Math.round(val));
    return val.toFixed(1);
  }

  function buildArrivalsSvg(day, cfg) {
    const counts = (day.arrivals || []).slice(0, cfg.slots).map(v => Number(v) || 0);
    while (counts.length < cfg.slots) counts.push(0);
    const hasGroupInSlot = new Array(cfg.slots).fill(false);
    for (const g of day.groups || []) {
      const m = parseHHMM(g.at);
      if (m === null) continue;
      const idx = clamp(Math.floor((m - cfg.openMin) / cfg.slotMin), 0, cfg.slots - 1);
      counts[idx] += Number(g.size) || 0;
      hasGroupInSlot[idx] = true;
    }

    const total = counts.reduce((a, b) => a + b, 0);
    let peakIdx = 0;
    for (let i = 1; i < counts.length; i += 1) {
      if (counts[i] > counts[peakIdx]) peakIdx = i;
    }
    const maxVal = Math.max(1, counts[peakIdx]);
    const slotLabel = idx => formatHHMM(cfg.openMin + idx * cfg.slotMin);

    const w = 640;
    const h = 176;
    const padL = 8;
    const padR = 8;
    const padT = 22;
    const padB = 26;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const step = innerW / counts.length;
    const barW = Math.max(12, Math.floor(step * 0.62));

    const svg = svgEl("svg", {
      class: "extra-bar-chart",
      viewBox: `0 0 ${w} ${h}`,
      role: "img",
      "aria-label": t("custom.arrivalsAria", { count: counts.length, total: intFmt.format(total) }),
    });

    svg.append(svgEl("line", {
      class: "extra-bar-axis",
      x1: padL, y1: padT + innerH, x2: w - padR, y2: padT + innerH,
    }));

    counts.forEach((val, idx) => {
      const barH = Math.max(1, Math.round((val / maxVal) * innerH));
      const x = Math.round(padL + idx * step + (step - barW) / 2);
      const y = padT + innerH - barH;
      const g = svgEl("g");
      const timeStr = slotLabel(idx);
      g.append(svgEl("title", null, `${timeStr}：${val}`));
      g.append(svgEl("rect", {
        class: hasGroupInSlot[idx] ? "extra-bar-rect extra-bar-rect--group" : "extra-bar-rect",
        x, y, width: barW, height: barH,
      }));
      g.append(svgEl("text", {
        class: "extra-bar-val",
        x: x + barW / 2,
        y: y - 5,
        "text-anchor": "middle",
      }, val));
      if (idx % 2 === 0 || counts.length <= 8) {
        g.append(svgEl("text", {
          class: "extra-bar-label",
          x: x + barW / 2,
          y: padT + innerH + 16,
          "text-anchor": "middle",
        }, timeStr));
      }
      svg.append(g);
    });

    const caption = t("custom.arrivalsCaption", {
      total: intFmt.format(total),
      peakTime: slotLabel(peakIdx),
      peakCount: intFmt.format(counts[peakIdx]),
    });

    return { svg, caption };
  }

  let cleanupFn = null;

  app.registerTab({
    id: "custom",
    mount(el) {
      if (!window.MarketSim) {
        const msg = document.createElement("p");
        msg.className = "market-note";
        msg.textContent = t("custom.engineUnavailable");
        el.replaceChildren(msg);
        return;
      }

      const cfg = getSimConstants();
      let params = defaultParams(cfg);
      let currentRun = null;
      let previousRun = null;
      let activeTask = null;
      let isRunning = false;
      const parCache = new Map();

      const seedOptionsHtml = [
        ...cfg.seeds.map((s, idx) =>
          `<option value="${s}">${idx === 0
            ? t("custom.seedDefault", { seed: s })
            : t("custom.seedOne", { seed: s })}</option>`
        ),
        `<option value="all">${t("custom.seedAll", { count: cfg.seeds.length })}</option>`,
      ].join("");

      const lightingOptionsHtml = cfg.lightingOptions
        .map(v => `<option value="${v}">${v}</option>`)
        .join("");

      const weekdayOptionsHtml = [1, 2, 3, 4, 5, 6, 7]
        .map(d => `<option value="${d}">${t("custom.weekday." + d)}</option>`)
        .join("");

      el.innerHTML = `
        <section class="extra-section">
          <div class="extra-head">
            <h2>${t("custom.title")}</h2>
          </div>
          <p class="extra-lead">${t("custom.intro")}</p>
          <p class="market-note">${t("custom.simOnlyNote")}</p>
        </section>

        <section class="extra-section extra-custom-top">
          <div>
            <div class="extra-head">
              <h3>${t("custom.paramsHeading")}</h3>
              <button type="button" class="market-quiet" data-action="reset">${t("custom.reset")}</button>
            </div>
            <div class="extra-controls">
              <div class="extra-control-row" data-field="temp_c">
                <label class="extra-control-label" for="extra-temp-range">${t("custom.temp")}</label>
                <div class="extra-range-wrap">
                  <input id="extra-temp-range" class="extra-range" type="range" step="1"
                    min="${cfg.ranges.temp_c[0]}" max="${cfg.ranges.temp_c[1]}">
                </div>
                <span class="extra-num-group">
                  <input id="extra-temp-num" class="extra-num-input" type="number" step="1"
                    min="${cfg.ranges.temp_c[0]}" max="${cfg.ranges.temp_c[1]}" aria-label="${t("custom.temp")}">
                  <span class="extra-unit">${t("custom.tempUnit")}</span>
                </span>
              </div>

              <div class="extra-control-row" data-field="rain_mm">
                <label class="extra-control-label" for="extra-rain-range">${t("custom.rain")}</label>
                <div class="extra-range-wrap">
                  <input id="extra-rain-range" class="extra-range" type="range" step="1"
                    min="${cfg.ranges.rain_mm[0]}" max="${cfg.ranges.rain_mm[1]}">
                </div>
                <span class="extra-num-group">
                  <input id="extra-rain-num" class="extra-num-input" type="number" step="1"
                    min="${cfg.ranges.rain_mm[0]}" max="${cfg.ranges.rain_mm[1]}" aria-label="${t("custom.rain")}">
                  <span class="extra-unit">${t("custom.rainUnit")}</span>
                </span>
              </div>

              <div class="extra-control-row" data-field="crowd_pct">
                <label class="extra-control-label" for="extra-crowd-range">${t("custom.crowd")}</label>
                <div class="extra-range-wrap">
                  <input id="extra-crowd-range" class="extra-range" type="range" step="1"
                    min="${cfg.ranges.crowd_pct[0]}" max="${cfg.ranges.crowd_pct[1]}">
                </div>
                <span class="extra-num-group">
                  <input id="extra-crowd-num" class="extra-num-input" type="number" step="1"
                    min="${cfg.ranges.crowd_pct[0]}" max="${cfg.ranges.crowd_pct[1]}" aria-label="${t("custom.crowd")}">
                  <span class="extra-unit">${t("custom.crowdUnit")}</span>
                </span>
              </div>

              <div class="extra-control-row extra-control-row--select">
                <label class="extra-control-label" for="extra-lighting">${t("custom.lighting")}</label>
                <select id="extra-lighting">${lightingOptionsHtml}</select>
              </div>

              <div class="extra-control-row extra-control-row--select">
                <label class="extra-control-label" for="extra-weekday">
                  <span>${t("custom.weekday")}</span>
                  <small>${t("custom.weekdayNote")}</small>
                </label>
                <select id="extra-weekday">${weekdayOptionsHtml}</select>
              </div>

              <div class="extra-control-row extra-control-row--select">
                <label class="extra-toggle-label" for="extra-group-toggle">
                  <input id="extra-group-toggle" type="checkbox">
                  <span>${t("custom.groupToggle")}</span>
                </label>
                <div></div>
              </div>

              <div class="extra-group-fields" id="extra-group-fields" hidden>
                <div class="extra-control-row extra-control-row--select">
                  <label class="extra-control-label" for="extra-group-at">${t("custom.groupAt")}</label>
                  <div class="extra-group-time-wrap">
                    <input id="extra-group-at" class="extra-group-time" type="text" inputmode="numeric"
                      placeholder="19:00" aria-describedby="extra-group-at-hint">
                    <p id="extra-group-at-hint" class="extra-field-hint">${t("custom.groupAtHint", {
                      min: formatHHMM(cfg.groupMin), max: formatHHMM(cfg.groupMax),
                    })}</p>
                    <p id="extra-group-at-err" class="extra-field-error" role="alert" hidden></p>
                  </div>
                </div>
                <div class="extra-control-row" data-field="groupSize">
                  <label class="extra-control-label" for="extra-group-size-range">${t("custom.groupSize")}</label>
                  <div class="extra-range-wrap">
                    <input id="extra-group-size-range" class="extra-range" type="range" step="1"
                      min="${cfg.ranges.group_size[0]}" max="${cfg.ranges.group_size[1]}">
                  </div>
                  <span class="extra-num-group">
                    <input id="extra-group-size-num" class="extra-num-input" type="number" step="1"
                      min="${cfg.ranges.group_size[0]}" max="${cfg.ranges.group_size[1]}" aria-label="${t("custom.groupSize")}">
                    <span class="extra-unit">${t("custom.groupSizeUnit")}</span>
                  </span>
                </div>
              </div>

              <div class="extra-control-row extra-control-row--select">
                <label class="extra-control-label" for="extra-seed">${t("custom.seed")}</label>
                <select id="extra-seed">${seedOptionsHtml}</select>
              </div>
            </div>

            <div class="extra-run-bar">
              <button type="button" class="extra-btn-primary" data-action="run">${t("custom.run")}</button>
              <button type="button" data-action="cancel" hidden>${t("custom.cancel")}</button>
              <button type="button" data-action="replay">${t("custom.replay")}</button>
            </div>
            <p class="extra-status" id="extra-decision-status" aria-live="polite"></p>
            <p class="extra-status" id="extra-run-status" role="status" aria-live="polite"></p>
          </div>

          <div>
            <div class="extra-head">
              <h3>${t("custom.decisionHeading")}</h3>
            </div>
            <div id="extra-decision-slot"></div>
          </div>
        </section>

        <section class="extra-section" id="extra-results" hidden></section>
      `;

      const tempRange = el.querySelector("#extra-temp-range");
      const tempNum = el.querySelector("#extra-temp-num");
      const rainRange = el.querySelector("#extra-rain-range");
      const rainNum = el.querySelector("#extra-rain-num");
      const crowdRange = el.querySelector("#extra-crowd-range");
      const crowdNum = el.querySelector("#extra-crowd-num");
      const lightingSelect = el.querySelector("#extra-lighting");
      const weekdaySelect = el.querySelector("#extra-weekday");
      const groupToggle = el.querySelector("#extra-group-toggle");
      const groupFields = el.querySelector("#extra-group-fields");
      const groupAtInput = el.querySelector("#extra-group-at");
      const groupAtErr = el.querySelector("#extra-group-at-err");
      const groupSizeRange = el.querySelector("#extra-group-size-range");
      const groupSizeNum = el.querySelector("#extra-group-size-num");
      const seedSelect = el.querySelector("#extra-seed");
      const runBtn = el.querySelector('[data-action="run"]');
      const cancelBtn = el.querySelector('[data-action="cancel"]');
      const replayBtn = el.querySelector('[data-action="replay"]');
      const resetBtn = el.querySelector('[data-action="reset"]');
      const decisionStatusEl = el.querySelector("#extra-decision-status");
      const runStatusEl = el.querySelector("#extra-run-status");
      const resultsEl = el.querySelector("#extra-results");

      app.decisionInput(el.querySelector("#extra-decision-slot"));

      function bindRangePair(rangeEl, numEl, key, min, max, unitStr) {
        const updateAria = val => {
          rangeEl.setAttribute("aria-valuetext", val + " " + unitStr);
        };
        rangeEl.addEventListener("input", () => {
          const val = clamp(Math.round(Number(rangeEl.value)), min, max);
          params[key] = val;
          numEl.value = String(val);
          updateAria(val);
        });
        numEl.addEventListener("input", () => {
          if (numEl.value === "" || numEl.value === "-") return;
          const parsed = Number(numEl.value);
          if (!Number.isFinite(parsed)) return;
          const clamped = clamp(Math.round(parsed), min, max);
          params[key] = clamped;
          rangeEl.value = String(clamped);
          updateAria(clamped);
        });
        const commitNum = () => {
          const parsed = Number(numEl.value);
          const clamped = Number.isFinite(parsed) ? clamp(Math.round(parsed), min, max) : params[key];
          params[key] = clamped;
          numEl.value = String(clamped);
          rangeEl.value = String(clamped);
          updateAria(clamped);
        };
        numEl.addEventListener("change", commitNum);
        numEl.addEventListener("blur", commitNum);
        return () => {
          rangeEl.value = String(params[key]);
          numEl.value = String(params[key]);
          updateAria(params[key]);
        };
      }

      const syncTemp = bindRangePair(tempRange, tempNum, "temp_c", cfg.ranges.temp_c[0], cfg.ranges.temp_c[1], t("custom.tempUnit"));
      const syncRain = bindRangePair(rainRange, rainNum, "rain_mm", cfg.ranges.rain_mm[0], cfg.ranges.rain_mm[1], t("custom.rainUnit"));
      const syncCrowd = bindRangePair(crowdRange, crowdNum, "crowd_pct", cfg.ranges.crowd_pct[0], cfg.ranges.crowd_pct[1], t("custom.crowdUnit"));
      const syncGroupSize = bindRangePair(groupSizeRange, groupSizeNum, "groupSize", cfg.ranges.group_size[0], cfg.ranges.group_size[1], t("custom.groupSizeUnit"));

      function validateGroupAt() {
        if (!params.hasGroup) {
          groupAtErr.hidden = true;
          groupAtInput.setAttribute("aria-invalid", "false");
          return true;
        }
        const m = parseHHMM(groupAtInput.value);
        if (m === null || m < cfg.groupMin || m > cfg.groupMax) {
          groupAtErr.textContent = t("custom.groupAtInvalid", {
            min: formatHHMM(cfg.groupMin), max: formatHHMM(cfg.groupMax),
          });
          groupAtErr.hidden = false;
          groupAtInput.setAttribute("aria-invalid", "true");
          return false;
        }
        params.groupAt = formatHHMM(m);
        groupAtInput.value = params.groupAt;
        groupAtErr.hidden = true;
        groupAtInput.setAttribute("aria-invalid", "false");
        return true;
      }

      function paintControls() {
        syncTemp();
        syncRain();
        syncCrowd();
        syncGroupSize();
        lightingSelect.value = params.lighting;
        weekdaySelect.value = String(params.weekday);
        groupToggle.checked = params.hasGroup;
        groupFields.hidden = !params.hasGroup;
        groupAtInput.value = params.groupAt;
        seedSelect.value = params.seedMode;
        validateGroupAt();
      }

      lightingSelect.addEventListener("change", () => { params.lighting = lightingSelect.value; });
      weekdaySelect.addEventListener("change", () => { params.weekday = Number(weekdaySelect.value); });
      groupToggle.addEventListener("change", () => {
        params.hasGroup = groupToggle.checked;
        groupFields.hidden = !params.hasGroup;
        validateGroupAt();
      });
      groupAtInput.addEventListener("change", validateGroupAt);
      groupAtInput.addEventListener("blur", validateGroupAt);
      seedSelect.addEventListener("change", () => { params.seedMode = seedSelect.value; });

      resetBtn.addEventListener("click", () => {
        params = defaultParams(cfg);
        paintControls();
      });

      function resolveDecision() {
        const hasText = Boolean(state.decisionText && state.decisionText.trim());
        if (!hasText) {
          const base = window.MARKET_DATA?.baseline || null;
          return { decision: base, isBaseline: true, invalid: !base };
        }
        if (state.decision) {
          return { decision: state.decision, isBaseline: false, invalid: false };
        }
        return { decision: null, isBaseline: false, invalid: true };
      }

      function paintDecisionStatus() {
        const info = resolveDecision();
        if (info.invalid && !info.isBaseline) {
          decisionStatusEl.textContent = t("custom.invalidDecision");
          decisionStatusEl.dataset.state = "warn";
          runBtn.disabled = true;
          return;
        }
        if (info.invalid && info.isBaseline) {
          decisionStatusEl.textContent = t("custom.noBaseline");
          decisionStatusEl.dataset.state = "warn";
          runBtn.disabled = true;
          return;
        }
        runBtn.disabled = isRunning;
        if (info.isBaseline) {
          decisionStatusEl.textContent = t("custom.usingBaseline");
          decisionStatusEl.dataset.state = "";
        } else if (state.precheck && !state.precheck.ok) {
          decisionStatusEl.textContent = t("custom.precheckWarn");
          decisionStatusEl.dataset.state = "warn";
        } else if (info.decision.nickname) {
          decisionStatusEl.textContent = t("custom.usingCurrent", { name: info.decision.nickname });
          decisionStatusEl.dataset.state = "";
        } else {
          decisionStatusEl.textContent = t("custom.usingCurrentAnon");
          decisionStatusEl.dataset.state = "";
        }
        // 輸入區改了還沒按「套用」：執行時用的仍是已套用的那一份，提醒一下
        if (app.decisionDraft?.dirty()) decisionStatusEl.textContent += t("custom.draftDirty");
      }

      app.on("decision", paintDecisionStatus);
      app.decisionDraft?.on(paintDecisionStatus);

      async function ensureDayWithPar(p) {
        const day = buildDayObject(p);
        if (parCache.has(day.id)) {
          day.par = parCache.get(day.id);
          return day;
        }
        const baseline = window.MARKET_DATA?.baseline;
        if (!baseline) {
          throw new Error(t("custom.noBaseline"));
        }
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
        day.par = window.MarketSim.computePar(day, baseline);
        parCache.set(day.id, day.par);
        return day;
      }

      function renderDiffCell(delta, formatFn, invertGood) {
        const td = document.createElement("td");
        td.className = "extra-num";
        if (delta === 0) {
          td.classList.add("extra-diff-zero");
          td.textContent = "0";
          return td;
        }
        const isGood = invertGood ? delta < 0 : delta > 0;
        td.classList.add(isGood ? "extra-diff-pos" : "extra-diff-neg");
        const sign = delta > 0 ? "+" : "-";
        td.textContent = sign + formatFn(Math.abs(delta));
        return td;
      }

      function buildComparisonTable(rows, cur, prev) {
        const wrap = document.createElement("div");
        wrap.className = "market-table-scroll";
        wrap.tabIndex = 0;
        const table = document.createElement("table");
        table.className = "extra-data-table";
        const thead = document.createElement("thead");
        const htr = document.createElement("tr");
        const thMetric = document.createElement("th");
        thMetric.scope = "col";
        thMetric.textContent = t("custom.colMetric");
        const thCur = document.createElement("th");
        thCur.scope = "col";
        thCur.className = "extra-num";
        thCur.textContent = t("custom.colCurrent");
        htr.append(thMetric, thCur);
        if (prev) {
          const thPrev = document.createElement("th");
          thPrev.scope = "col";
          thPrev.className = "extra-num";
          thPrev.textContent = t("custom.colPrevious");
          const thDiff = document.createElement("th");
          thDiff.scope = "col";
          thDiff.className = "extra-num";
          thDiff.textContent = t("custom.colDiff");
          htr.append(thPrev, thDiff);
        }
        thead.append(htr);
        table.append(thead);

        const tbody = document.createElement("tbody");
        for (const row of rows) {
          const tr = document.createElement("tr");
          if (row.isTotal) tr.className = "extra-row-total";
          const th = document.createElement("th");
          th.scope = "row";
          th.textContent = row.label;
          const tdCur = document.createElement("td");
          tdCur.className = "extra-num";
          tdCur.textContent = row.format(row.get(cur), cur);
          tr.append(th, tdCur);
          if (prev) {
            const tdPrev = document.createElement("td");
            tdPrev.className = "extra-num";
            tdPrev.textContent = row.format(row.get(prev), prev);
            tr.append(tdPrev);
            const delta = Math.round((row.get(cur) - row.get(prev)) * 10) / 10;
            tr.append(renderDiffCell(delta, row.diffFormat || row.format, Boolean(row.invertGood)));
          }
          tbody.append(tr);
        }
        table.append(tbody);
        wrap.append(table);
        return wrap;
      }

      function renderResults() {
        if (!currentRun) {
          resultsEl.hidden = true;
          resultsEl.replaceChildren();
          return;
        }
        resultsEl.hidden = false;
        const cur = currentRun;
        const prev = previousRun;
        const w = cfg.weights10;
        const maxTotal = (w.profit + w.satisfaction + w.safety + w.waste) / 10;

        const scoreRows = [
          {
            label: t("custom.scoreTotal", { max: maxTotal }),
            get: r => r.score.total10,
            format: v => t("custom.unitScore", { value: formatTenths(v) }),
            diffFormat: v => formatTenths(v),
            isTotal: true,
          },
          {
            label: t("custom.scoreProfit", { max: w.profit / 10 }),
            get: r => r.score.profit10,
            format: v => t("custom.unitScore", { value: formatTenths(v) }),
            diffFormat: v => formatTenths(v),
          },
          {
            label: t("custom.scoreSatisfaction", { max: w.satisfaction / 10 }),
            get: r => r.score.satisfaction10,
            format: v => t("custom.unitScore", { value: formatTenths(v) }),
            diffFormat: v => formatTenths(v),
          },
          {
            label: t("custom.scoreSafety", { max: w.safety / 10 }),
            get: r => r.score.safety10,
            format: v => t("custom.unitScore", { value: formatTenths(v) }),
            diffFormat: v => formatTenths(v),
          },
          {
            label: t("custom.scoreWaste", { max: w.waste / 10 }),
            get: r => r.score.waste10,
            format: v => t("custom.unitScore", { value: formatTenths(v) }),
            diffFormat: v => formatTenths(v),
          },
          {
            label: t("custom.metricProfit"),
            get: r => r.profit,
            format: v => t("custom.unitCurrency", { value: intFmt.format(v) }),
            diffFormat: v => intFmt.format(Math.round(v)),
          },
          {
            label: t("custom.metricParBase"),
            get: r => r.par.base_profit,
            format: v => t("custom.unitCurrency", { value: intFmt.format(v) }),
            diffFormat: v => intFmt.format(Math.round(v)),
          },
          {
            label: t("custom.metricParRef"),
            get: r => r.par.ref_profit,
            format: v => t("custom.unitCurrency", { value: intFmt.format(v) }),
            diffFormat: v => intFmt.format(Math.round(v)),
          },
          {
            label: t("custom.metricArrived"),
            get: r => r.arrived,
            format: v => t("custom.unitPeople", { value: intFmt.format(v) }),
            diffFormat: v => intFmt.format(Math.round(v)),
          },
          {
            label: t("custom.metricAvgWait"),
            get: r => r.avgWaitS,
            format: v => formatSeconds(v),
            diffFormat: v => t("custom.unitSeconds", { value: Math.round(v) }),
            invertGood: true,
          },
          {
            label: t("custom.metricAvgSat"),
            get: r => r.avgSat10,
            format: v => t("custom.unitScore", { value: formatTenths(v) }),
            diffFormat: v => formatTenths(v),
          },
        ];

        const eventRows = [
          {
            label: t("custom.eventPowerTrip"),
            get: r => r.events.powerTrips,
            format: (v, r) => t("custom.unitTimes", { value: formatCount(v, r.seedCount > 1) }),
            diffFormat: v => Number.isInteger(v) ? String(v) : v.toFixed(1),
            invertGood: true,
          },
          {
            label: t("custom.eventSuspended"),
            get: r => r.events.suspensions,
            format: (v, r) => t("custom.unitTimes", { value: formatCount(v, r.seedCount > 1) }),
            diffFormat: v => Number.isInteger(v) ? String(v) : v.toFixed(1),
            invertGood: true,
          },
          {
            label: t("custom.eventStockout"),
            get: r => r.events.stockoutMin,
            format: v => t("custom.unitMinutes", { value: intFmt.format(v) }),
            diffFormat: v => t("custom.unitMinutes", { value: intFmt.format(Math.round(v)) }),
            invertGood: true,
          },
          {
            label: t("custom.eventFireBlock"),
            get: r => r.events.fireBlockMin,
            format: v => t("custom.unitMinutes", { value: intFmt.format(v) }),
            diffFormat: v => t("custom.unitMinutes", { value: intFmt.format(Math.round(v)) }),
            invertGood: true,
          },
          {
            label: t("custom.eventOvercrowd"),
            get: r => r.events.overcrowdMin,
            format: v => t("custom.unitMinutes", { value: intFmt.format(v) }),
            diffFormat: v => t("custom.unitMinutes", { value: intFmt.format(Math.round(v)) }),
            invertGood: true,
          },
        ];

        resultsEl.replaceChildren();

        const header = document.createElement("div");
        header.className = "extra-head";
        const h3 = document.createElement("h3");
        h3.textContent = t("custom.resultsHeading");
        const actions = document.createElement("div");
        actions.className = "market-actions";
        if (prev) {
          const clearPrevBtn = document.createElement("button");
          clearPrevBtn.type = "button";
          clearPrevBtn.className = "market-quiet";
          clearPrevBtn.textContent = t("custom.clearPrev");
          clearPrevBtn.addEventListener("click", () => {
            previousRun = null;
            renderResults();
          });
          actions.append(clearPrevBtn);
        }
        const replayResBtn = document.createElement("button");
        replayResBtn.type = "button";
        replayResBtn.textContent = t("custom.replay");
        replayResBtn.addEventListener("click", () => {
          app.set({ customDay: cur.day });
          app.go("market");
        });
        actions.append(replayResBtn);
        header.append(h3, actions);

        const meta = document.createElement("dl");
        meta.className = "extra-scenario-meta";
        const curMeta = document.createElement("div");
        const curDt = document.createElement("dt");
        curDt.textContent = `${t("custom.colCurrent")}・${cur.seedLabel}`;
        const curDd = document.createElement("dd");
        curDd.textContent = cur.tag;
        curMeta.append(curDt, curDd);
        meta.append(curMeta);
        if (prev) {
          const prevMeta = document.createElement("div");
          const prevDt = document.createElement("dt");
          prevDt.textContent = `${t("custom.colPrevious")}・${prev.seedLabel}`;
          const prevDd = document.createElement("dd");
          prevDd.textContent = prev.tag;
          prevMeta.append(prevDt, prevDd);
          meta.append(prevMeta);
        }

        const grid = document.createElement("div");
        grid.className = "extra-results-grid";

        const scoreBlock = document.createElement("div");
        const scoreH = document.createElement("h4");
        scoreH.textContent = t("custom.scoreHeading");
        scoreBlock.append(scoreH, buildComparisonTable(scoreRows, cur, prev));

        const eventBlock = document.createElement("div");
        const eventH = document.createElement("h4");
        eventH.textContent = t("custom.eventsHeading");
        eventBlock.append(eventH, buildComparisonTable(eventRows, cur, prev));

        grid.append(scoreBlock, eventBlock);

        // Stalls table
        const stallsBlock = document.createElement("div");
        stallsBlock.className = "extra-section";
        const stallsH = document.createElement("h4");
        stallsH.textContent = t("custom.stallsHeading");
        const stallsWrap = document.createElement("div");
        stallsWrap.className = "market-table-scroll";
        stallsWrap.tabIndex = 0;
        const sTable = document.createElement("table");
        sTable.className = "extra-data-table";
        sTable.innerHTML = `
          <thead>
            <tr>
              <th scope="col">${t("custom.stallSlot")}</th>
              <th scope="col">${t("custom.stallType")}</th>
              <th scope="col" class="extra-num">${t("custom.stallSold")}</th>
              <th scope="col" class="extra-num">${t("custom.stallRevenue")}</th>
              <th scope="col" class="extra-num">${t("custom.stallStockout")}</th>
              <th scope="col" class="extra-num">${t("custom.stallWaste")}</th>
              <th scope="col" class="extra-num">${t("custom.stallSuspended")}</th>
              <th scope="col" class="extra-num">${t("custom.stallMaxQueue")}</th>
            </tr>
          </thead>
          <tbody></tbody>`;
        const sBody = sTable.querySelector("tbody");
        for (const st of cur.stalls) {
          const tr = document.createElement("tr");
          const cells = [
            { text: st.slot, cls: "extra-mono" },
            { text: st.typeName, cls: "" },
            { text: intFmt.format(st.sold), cls: "extra-num" },
            { text: intFmt.format(st.revenue), cls: "extra-num" },
            { text: intFmt.format(st.stockoutMin), cls: "extra-num" },
            { text: intFmt.format(st.waste), cls: "extra-num" },
            { text: intFmt.format(st.suspendedMin), cls: "extra-num" },
            { text: intFmt.format(st.maxQueue), cls: "extra-num" },
          ];
          for (const c of cells) {
            const td = document.createElement("td");
            if (c.cls) td.className = c.cls;
            td.textContent = c.text;
            tr.append(td);
          }
          sBody.append(tr);
        }
        stallsWrap.append(sTable);
        stallsBlock.append(stallsH, stallsWrap);

        // Arrivals bar chart
        const chartBlock = document.createElement("div");
        chartBlock.className = "extra-section";
        const chartH = document.createElement("h4");
        chartH.textContent = t("custom.arrivalsHeading");
        const { svg, caption } = buildArrivalsSvg(cur.day, cfg);
        const capP = document.createElement("p");
        capP.className = "extra-chart-caption";
        capP.textContent = caption;
        chartBlock.append(chartH, svg, capP);

        resultsEl.append(header, meta, grid, stallsBlock, chartBlock);
      }

      function cancelActiveRun() {
        if (activeTask && typeof activeTask.cancel === "function") {
          activeTask.cancel();
        }
        activeTask = null;
        isRunning = false;
        cancelBtn.hidden = true;
        runBtn.textContent = t("custom.run");
        paintDecisionStatus();
      }

      runBtn.addEventListener("click", async () => {
        if (!validateGroupAt()) {
          groupAtInput.focus();
          return;
        }
        const info = resolveDecision();
        if (info.invalid || !info.decision) {
          paintDecisionStatus();
          return;
        }
        cancelActiveRun();
        isRunning = true;
        runBtn.disabled = true;
        runBtn.textContent = t("custom.running");
        cancelBtn.hidden = false;
        runStatusEl.textContent = t("custom.progressPar");
        runStatusEl.dataset.state = "";

        const snapshot = { ...params };
        const seeds = snapshot.seedMode === "all"
          ? cfg.seeds.slice()
          : [Number(snapshot.seedMode)];
        const seedLabel = snapshot.seedMode === "all"
          ? t("custom.seedAll", { count: seeds.length })
          : t("custom.seedOne", { seed: seeds[0] });

        try {
          const day = await ensureDayWithPar(snapshot);
          if (!isRunning) return;
          const task = app.runDays(info.decision, [day], seeds, prog => {
            runStatusEl.textContent = t("custom.progressStep", {
              completed: prog.completed,
              total: prog.total,
              seed: prog.seed,
            });
          });
          activeTask = task;
          const rows = await task;
          if (activeTask !== task) return;
          const results = rows[0]?.results || [];
          if (!results.length) return;
          const summary = summarizeResults(results, day, snapshot, seedLabel);
          if (currentRun) previousRun = currentRun;
          currentRun = summary;
          runStatusEl.textContent = t("custom.progressDone");
          renderResults();
        } catch (err) {
          if (err && err.name === "AbortError") return;
          runStatusEl.textContent = t("custom.runError", { message: err?.message || String(err) });
          runStatusEl.dataset.state = "warn";
        } finally {
          activeTask = null;
          isRunning = false;
          cancelBtn.hidden = true;
          runBtn.textContent = t("custom.run");
          paintDecisionStatus();
        }
      });

      cancelBtn.addEventListener("click", () => {
        cancelActiveRun();
        runStatusEl.textContent = "";
      });

      replayBtn.addEventListener("click", async () => {
        if (!validateGroupAt()) {
          groupAtInput.focus();
          return;
        }
        try {
          const day = await ensureDayWithPar({ ...params });
          app.set({ customDay: day });
          app.go("market");
        } catch (err) {
          runStatusEl.textContent = t("custom.runError", { message: err?.message || String(err) });
          runStatusEl.dataset.state = "warn";
        }
      });

      paintControls();
      paintDecisionStatus();

      cleanupFn = cancelActiveRun;
    },
    show() {},
    hide() {
      cleanupFn?.();
    },
  });
})();
