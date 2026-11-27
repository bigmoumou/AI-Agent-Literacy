(() => {
  "use strict";

  const app = window.MarketApp;
  const { t } = app;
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

  function formatTenths(v10) {
    return (Number(v10) / 10).toFixed(1);
  }

  function normalizeHash(str) {
    return String(str || "").trim().toLowerCase();
  }

  function shortDayHeader(day, idx) {
    if (!day) return "D" + (idx + 1);
    if (day.label) return day.label;
    return day.id || "D" + (idx + 1);
  }

  function compareStrings(a, b) {
    const sa = String(a || "");
    const sb = String(b || "");
    if (sa < sb) return -1;
    if (sa > sb) return 1;
    return 0;
  }

  function renderPending(el) {
    const schedule = window.MARKET_SCHEDULE || {};
    const sim = window.MarketSim;
    const seedCount = Array.isArray(sim?.OFFICIAL_SEEDS) && sim.OFFICIAL_SEEDS.length
      ? sim.OFFICIAL_SEEDS.length
      : 5;
    const scoring = sim?.SCORING || {};
    const penalty = (scoring.violation_points10 ?? 80) / 10;
    const meanWeight = ((scoring.round_mean_pct ?? 70) / 100).toFixed(1);
    const minWeight = ((scoring.round_min_pct ?? 30) / 100).toFixed(1);

    // 截止和揭曉的時間：config/schedule.js 有填才出現那一列（和題目分頁一樣；老師 2026-11-27：沒填時那兩列「不需要」）。
    const dates = [
      ["grades.deadline", "extra-grades-deadline", schedule.deadline_r1],
      ["grades.revealTime", "extra-grades-reveal-time", schedule.reveal_r1],
    ].map(([key, id, value]) => [key, id, String(value || "").trim()]).filter(([, , value]) => value);
    const dateRows = dates.map(([key, id]) => `<div><dt>${t(key)}</dt><dd id="${id}"></dd></div>`).join("");
    const sha = String(schedule.test_sha256 || "").trim();

    el.innerHTML = `
      <section class="extra-section extra-pending-hero">
        <h2>${t("grades.pendingHeading")}</h2>
        <p class="extra-lead">${t("grades.pendingLead")}</p>
        ${dates.length ? `<dl class="market-dates">${dateRows}</dl>` : ""}
      </section>

      <section class="extra-section extra-two-col">
        <div>
          <div class="extra-head">
            <h3>${t("grades.fingerprintHeading")}</h3>
          </div>
          <div class="extra-hash-box">
            <code class="extra-hash-code" id="extra-pending-sha"></code>
            <button type="button" id="extra-copy-sha" hidden>${t("grades.copy")}</button>
          </div>
          <p class="extra-status" id="extra-copy-status" role="status" aria-live="polite"></p>
          <p class="market-muted">${t("grades.fingerprintExplain")}</p>
        </div>

        <div>
          <div class="extra-head">
            <h3>${t("grades.scoringHeading")}</h3>
          </div>
          <ol class="extra-rules-list">
            <li><span>${t("grades.scoringRule1", { seeds: seedCount })}</span></li>
            <li><span>${t("grades.scoringRule2", { penalty })}</span></li>
            <li><span>${t("grades.scoringRule3", { meanWeight, minWeight })}</span></li>
            <li><span>${t("grades.scoringRule4")}</span></li>
          </ol>
        </div>
      </section>
    `;

    dates.forEach(([, id, value]) => { el.querySelector("#" + id).textContent = value; });
    const shaEl = el.querySelector("#extra-pending-sha");
    const copyBtn = el.querySelector("#extra-copy-sha");
    const copyStatus = el.querySelector("#extra-copy-status");

    if (sha) {
      shaEl.textContent = sha;
      copyBtn.hidden = false;
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(sha);
          copyStatus.textContent = t("grades.copied");
        } catch {
          try {
            const tmp = document.createElement("textarea");
            tmp.value = sha;
            tmp.setAttribute("readonly", "");
            tmp.style.position = "fixed";
            tmp.style.opacity = "0";
            document.body.append(tmp);
            tmp.select();
            document.execCommand("copy");
            tmp.remove();
            copyStatus.textContent = t("grades.copied");
          } catch {
            copyStatus.textContent = t("grades.copyFail");
          }
        }
      });
    } else {
      shaEl.textContent = t("grades.fingerprintPending");
      copyBtn.hidden = true;
    }
  }

  function computeScatterSummary(entries) {
    const count = entries.length;
    if (!count) return "";
    let sumDrop10 = 0;
    let maxDrop10 = -Infinity;
    for (const e of entries) {
      const drop10 = (Number(e.train10) || 0) - (Number(e.round10) || 0);
      sumDrop10 += drop10;
      if (drop10 > maxDrop10) maxDrop10 = drop10;
    }
    const avgDrop10 = Math.round(sumDrop10 / count);
    if (maxDrop10 <= 0) {
      return t("grades.scatterSummaryNoDrop", {
        count,
        avg: formatTenths(Math.abs(avgDrop10)),
      });
    }
    if (avgDrop10 > 0) {
      return t("grades.scatterSummaryDrop", {
        count,
        avg: formatTenths(avgDrop10),
        max: formatTenths(maxDrop10),
      });
    }
    if (avgDrop10 < 0) {
      return t("grades.scatterSummaryGain", {
        count,
        avg: formatTenths(Math.abs(avgDrop10)),
        max: formatTenths(maxDrop10),
      });
    }
    return t("grades.scatterSummaryFlat", {
      count,
      max: formatTenths(maxDrop10),
    });
  }

  function renderRevealed(el, reveal) {
    const schedule = window.MARKET_SCHEDULE || {};
    const days = Array.isArray(reveal.days) ? reveal.days : [];
    const entries = Array.isArray(reveal.entries) ? reveal.entries : [];
    const lines = reveal.lines || {};
    const pass10 = Number(lines.pass10);
    const full10 = Number(lines.full10);
    const hasPass = Number.isFinite(pass10);
    const hasFull = Number.isFinite(full10);

    let sortCol = "rank";
    let sortDir = "asc";
    let query = "";

    el.innerHTML = `
      <section class="extra-section">
        <div class="extra-head">
          <h2>${t("grades.revealedHeading")}</h2>
          <span class="extra-kicker" id="extra-reveal-meta"></span>
        </div>
        <div class="extra-two-col">
          <div>
            <div class="extra-head">
              <h3>${t("grades.verifyHeading")}</h3>
              <button type="button" id="extra-verify-btn">${t("grades.verifyBtn")}</button>
            </div>
            <a class="market-link" id="extra-download-days" download>${t("grades.downloadDays")}</a>
            <div class="extra-verify-panel" id="extra-verify-panel" hidden>
              <p class="extra-verify-verdict" role="status"></p>
              <dl class="extra-verify-dl">
                <div><dt>${t("grades.verifyScheduled")}</dt><dd id="extra-scheduled-sha"></dd></div>
                <div><dt>${t("grades.verifyRevealed")}</dt><dd id="extra-revealed-sha"></dd></div>
                <div><dt>${t("grades.verifyComputed")}</dt><dd id="extra-computed-sha"></dd></div>
              </dl>
              <p class="market-muted">${t("grades.verifyLocalTitle")}</p>
              <ul class="extra-cmd-list">
                <li>${t("grades.verifyLocalWin").replace(/(certutil.+)/, "<code>$1</code>")}</li>
                <li>${t("grades.verifyLocalMac").replace(/(shasum.+)/, "<code>$1</code>")}</li>
              </ul>
            </div>
          </div>

          <div>
            <div class="extra-head">
              <h3>${t("grades.replayHeading")}</h3>
            </div>
            <p class="market-muted">${t("grades.replayLead")}</p>
            <div class="extra-replay-days" id="extra-replay-days"></div>
          </div>
        </div>
      </section>

      <section class="extra-section">
        <div class="extra-head">
          <h3>${t("grades.scatterHeading")}</h3>
        </div>
        <div class="extra-scatter-wrap">
          <div id="extra-scatter-host"></div>
          <p class="extra-scatter-readout" id="extra-scatter-readout" aria-live="polite">${t("grades.scatterHoverHint")}</p>
          <p class="extra-scatter-summary" id="extra-scatter-summary"></p>
        </div>
      </section>

      <section class="extra-section">
        <div class="extra-head">
          <h3>${t("grades.tableHeading")}</h3>
        </div>
        <div class="extra-board-tools">
          <label class="market-field">
            <span>${t("grades.searchLabel")}</span>
            <input type="search" id="extra-nick-search" placeholder="${t("grades.searchPlaceholder")}">
          </label>
          <button type="button" class="market-quiet" id="extra-nick-clear" hidden>${t("grades.searchClear")}</button>
          <p class="extra-board-status" id="extra-nick-status" role="status" aria-live="polite"></p>
        </div>
        <p class="extra-lines-legend" id="extra-lines-legend"></p>
        <div class="market-table-scroll" tabindex="0">
          <table class="extra-leaderboard" id="extra-leaderboard">
            <thead></thead>
            <tbody></tbody>
          </table>
        </div>
      </section>
    `;

    el.querySelector("#extra-reveal-meta").textContent = t("grades.revealedMeta", {
      round: reveal.round || "s1",
      version: reveal.sim_version || window.MarketSim?.VERSION || "",
      date: reveal.generated || "",
    });

    // Fingerprint verification
    const verifyBtn = el.querySelector("#extra-verify-btn");
    const verifyPanel = el.querySelector("#extra-verify-panel");
    const daysFile = reveal.days_file || "data/opening-week.json";
    const schedSha = normalizeHash(schedule.test_sha256);
    const revSha = normalizeHash(reveal.days_sha256);
    const empty = t("grades.verifyEmpty");
    const verdict = verifyPanel.querySelector("[role='status']");
    const computed = el.querySelector("#extra-computed-sha");
    el.querySelector("#extra-download-days").href = daysFile;
    el.querySelector("#extra-scheduled-sha").textContent = schedSha || t("grades.fingerprintPending");
    el.querySelector("#extra-revealed-sha").textContent = revSha || empty;
    verifyBtn.addEventListener("click", async () => {
      verifyPanel.hidden = false;
      delete verdict.dataset.ok;
      verdict.textContent = t("grades.verifyLoading");
      computed.textContent = empty;
      verifyBtn.disabled = true;
      try {
        const response = await fetch(daysFile, { cache: "no-store" });
        if (!response.ok) throw new Error(response.status);
        // Preserve any UTF-8 BOM so hashing the decoded text gives the file's byte hash.
        const fileText = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await response.arrayBuffer());
        const sha = window.MarketSim.sha256(fileText);
        computed.textContent = sha;
        const match = sha === schedSha && sha === revSha;
        verdict.dataset.ok = String(match);
        verdict.textContent = t(!schedSha || !revSha ? "grades.verifyMissing" : match ? "grades.verifyMatch" : "grades.verifyMismatch");
      } catch {
        verdict.textContent = t(location.protocol === "file:" ? "grades.verifyFile" : "grades.verifyUnavailable");
      } finally {
        verifyBtn.disabled = false;
      }
    });

    // Opening week replay buttons
    const replayHost = el.querySelector("#extra-replay-days");
    days.forEach((day, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "extra-replay-btn";
      btn.textContent = shortDayHeader(day, idx);
      btn.addEventListener("click", () => {
        app.set({ customDay: day });
        app.go("market");
      });
      replayHost.append(btn);
    });

    // Lines legend
    const legendEl = el.querySelector("#extra-lines-legend");
    if (hasFull && hasPass) {
      legendEl.textContent = t("grades.linesLegend", {
        full: formatTenths(full10),
        pass: formatTenths(pass10),
      });
    } else {
      legendEl.hidden = true;
    }

    // Scatter plot
    const scatterHost = el.querySelector("#extra-scatter-host");
    const scatterReadout = el.querySelector("#extra-scatter-readout");
    const scatterSummary = el.querySelector("#extra-scatter-summary");
    scatterSummary.textContent = computeScatterSummary(entries);

    function isEntryMatch(entry) {
      if (!query) return false;
      return String(entry.nickname || "").toLowerCase().includes(query);
    }

    function renderScatter() {
      const w = 600;
      const h = 380;
      const padL = 56;
      const padR = 22;
      const padT = 22;
      const padB = 48;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const xPos = v10 => padL + (Math.min(1000, Math.max(0, Number(v10) || 0)) / 1000) * plotW;
      const yPos = v10 => padT + plotH - (Math.min(1000, Math.max(0, Number(v10) || 0)) / 1000) * plotH;

      const svg = svgEl("svg", {
        class: "extra-scatter-svg",
        viewBox: `0 0 ${w} ${h}`,
        role: "img",
        "aria-label": t("grades.scatterAria", { count: entries.length }),
        "aria-describedby": "extra-scatter-summary",
      });

      // Grid & ticks
      for (let v = 0; v <= 100; v += 20) {
        const x = xPos(v * 10);
        const y = yPos(v * 10);
        svg.append(svgEl("line", { class: "extra-scatter-grid", x1: x, y1: padT, x2: x, y2: padT + plotH }));
        svg.append(svgEl("line", { class: "extra-scatter-grid", x1: padL, y1: y, x2: padL + plotW, y2: y }));
        svg.append(svgEl("text", {
          class: "extra-scatter-tick", x, y: padT + plotH + 19, "text-anchor": "middle",
        }, v));
        svg.append(svgEl("text", {
          class: "extra-scatter-tick", x: padL - 9, y: y + 4, "text-anchor": "end",
        }, v));
      }

      // Axes
      svg.append(svgEl("line", {
        class: "extra-scatter-axis", x1: padL, y1: padT + plotH, x2: padL + plotW, y2: padT + plotH,
      }));
      svg.append(svgEl("line", {
        class: "extra-scatter-axis", x1: padL, y1: padT, x2: padL, y2: padT + plotH,
      }));

      // Axis titles
      svg.append(svgEl("text", {
        class: "extra-scatter-axis-title",
        x: padL + plotW / 2,
        y: h - 6,
        "text-anchor": "middle",
      }, t("grades.scatterX")));
      svg.append(svgEl("text", {
        class: "extra-scatter-axis-title",
        x: 16,
        y: padT + plotH / 2,
        "text-anchor": "middle",
        transform: `rotate(-90 16 ${padT + plotH / 2})`,
      }, t("grades.scatterY")));

      // y = x diagonal line
      svg.append(svgEl("line", {
        class: "extra-scatter-diag",
        x1: xPos(0), y1: yPos(0), x2: xPos(1000), y2: yPos(1000),
      }));
      svg.append(svgEl("text", {
        class: "extra-scatter-diag-label",
        x: padL + plotW - 4,
        y: padT - 7,
        "text-anchor": "end",
      }, t("grades.scatterDiag")));

      // Draw non-matching points first, matching points on top
      const ordered = [...entries].sort((a, b) => Number(isEntryMatch(a)) - Number(isEntryMatch(b)));

      const showReadout = entry => {
        const diff10 = (Number(entry.round10) || 0) - (Number(entry.train10) || 0);
        const diffStr = (diff10 > 0 ? "+" : "") + formatTenths(diff10);
        scatterReadout.textContent = t("grades.scatterReadout", {
          nickname: entry.nickname,
          train: formatTenths(entry.train10),
          test: formatTenths(entry.round10),
          diff: diffStr,
        });
      };

      for (const entry of ordered) {
        const cx = xPos(entry.train10);
        const cy = yPos(entry.round10);
        const matched = isEntryMatch(entry);
        const g = svgEl("g", {
          class: matched ? "extra-scatter-point is-match" : "extra-scatter-point",
          tabindex: "0",
          role: "button",
          "aria-label": t("grades.scatterPointAria", {
            nickname: entry.nickname,
            train: formatTenths(entry.train10),
            test: formatTenths(entry.round10),
          }),
        });
        g.append(svgEl("title", null, t("grades.scatterPointAria", {
          nickname: entry.nickname,
          train: formatTenths(entry.train10),
          test: formatTenths(entry.round10),
        })));
        // Invisible hit area for easy touch/hover
        g.append(svgEl("circle", { class: "extra-scatter-hit", cx, cy, r: 12 }));

        if (matched) {
          // Shape + ring + amber fill + direct label so it never relies on color alone
          g.append(svgEl("circle", { class: "extra-scatter-match-ring", cx, cy, r: 9.5 }));
          const d = 6;
          g.append(svgEl("polygon", {
            class: "extra-scatter-match-diamond",
            points: `${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`,
          }));
          const anchor = cx > padL + plotW * 0.72 ? "end" : "start";
          const lx = anchor === "end" ? cx - 12 : cx + 12;
          const ly = cy < padT + 22 ? cy + 16 : cy - 8;
          g.append(svgEl("text", {
            class: "extra-scatter-match-label",
            x: lx,
            y: ly,
            "text-anchor": anchor,
          }, entry.nickname));
        } else {
          g.append(svgEl("circle", { class: "extra-scatter-dot", cx, cy, r: 4.5 }));
        }

        const activate = () => {
          svg.querySelectorAll(".extra-scatter-point.is-active").forEach(n => n.classList.remove("is-active"));
          g.classList.add("is-active");
          showReadout(entry);
        };
        g.addEventListener("mouseenter", activate);
        g.addEventListener("focus", activate);
        g.addEventListener("click", activate);
        svg.append(g);
      }

      scatterHost.replaceChildren(svg);
    }

    // Leaderboard
    const columns = [
      { id: "rank", label: t("grades.colRank"), numeric: true, defaultDir: "asc", get: e => Number(e.rank) || 0 },
      { id: "nickname", label: t("grades.colNickname"), numeric: false, defaultDir: "asc", get: e => String(e.nickname || "") },
      { id: "round10", label: t("grades.colRound"), numeric: true, defaultDir: "desc", get: e => Number(e.round10) || 0 },
      ...days.map((d, idx) => ({
        id: "day_" + idx,
        label: shortDayHeader(d, idx),
        numeric: true,
        defaultDir: "desc",
        dayIdx: idx,
        get: e => Number(e.days10?.[idx]) || 0,
      })),
      { id: "train10", label: t("grades.colTrain"), numeric: true, defaultDir: "desc", get: e => Number(e.train10) || 0 },
      { id: "predict10", label: t("grades.colPredict"), numeric: true, defaultDir: "desc", get: e => Number(e.predict10) || 0 },
    ];

    const table = el.querySelector("#extra-leaderboard");
    const thead = table.querySelector("thead");
    const tbody = table.querySelector("tbody");
    const searchInput = el.querySelector("#extra-nick-search");
    const searchClear = el.querySelector("#extra-nick-clear");
    const searchStatus = el.querySelector("#extra-nick-status");

    function renderHeader() {
      const tr = document.createElement("tr");
      for (const col of columns) {
        const th = document.createElement("th");
        th.scope = "col";
        const isSorted = sortCol === col.id;
        th.setAttribute("aria-sort", isSorted ? (sortDir === "asc" ? "ascending" : "descending") : "none");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = col.numeric ? "extra-sort-btn extra-sort-btn--num" : "extra-sort-btn";
        btn.setAttribute("aria-label", t("grades.sortHint", { col: col.label }));
        const labelSpan = document.createElement("span");
        labelSpan.textContent = col.label;
        const mark = document.createElement("span");
        mark.className = "extra-sort-mark";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = isSorted ? (sortDir === "asc" ? "↑" : "↓") : "↕";
        btn.append(labelSpan, mark);
        btn.addEventListener("click", () => {
          if (sortCol === col.id) {
            sortDir = sortDir === "asc" ? "desc" : "asc";
          } else {
            sortCol = col.id;
            sortDir = col.defaultDir;
          }
          renderHeader();
          renderRows(false);
        });
        th.append(btn);
        tr.append(th);
      }
      thead.replaceChildren(tr);
    }

    function makeLineRow(labelText) {
      const tr = document.createElement("tr");
      tr.className = "extra-line-row";
      const td = document.createElement("td");
      td.colSpan = columns.length;
      td.textContent = labelText;
      tr.append(td);
      return tr;
    }

    function renderRows(scrollToMatch) {
      const col = columns.find(c => c.id === sortCol) || columns[0];
      const factor = sortDir === "asc" ? 1 : -1;
      const sorted = [...entries].sort((a, b) => {
        const va = col.get(a);
        const vb = col.get(b);
        const cmp = col.numeric ? (va - vb) : compareStrings(va, vb);
        if (cmp !== 0) return cmp * factor;
        if (a.rank !== b.rank) return (a.rank || 0) - (b.rank || 0);
        return compareStrings(a.nickname, b.nickname);
      });

      // Show reference threshold lines when ordered by overall score (rank or round10)
      const showLines = (sortCol === "rank" || sortCol === "round10") && (hasFull || hasPass);
      const descendingScore = (sortCol === "rank" && sortDir === "asc")
        || (sortCol === "round10" && sortDir === "desc");

      const thresholds = [];
      if (showLines) {
        if (hasFull) thresholds.push({ value: full10, text: t("grades.lineFull", { score: formatTenths(full10) }) });
        if (hasPass) thresholds.push({ value: pass10, text: t("grades.linePass", { score: formatTenths(pass10) }) });
        thresholds.sort((a, b) => descendingScore ? (b.value - a.value) : (a.value - b.value));
      }
      let nextLineIdx = 0;

      tbody.replaceChildren();
      let firstMatchRow = null;
      let matchCount = 0;

      for (const entry of sorted) {
        const score = Number(entry.round10) || 0;
        while (nextLineIdx < thresholds.length) {
          const line = thresholds[nextLineIdx];
          const crossed = descendingScore ? score < line.value : score > line.value;
          if (!crossed) break;
          tbody.append(makeLineRow(line.text));
          nextLineIdx += 1;
        }

        const tr = document.createElement("tr");
        const matched = isEntryMatch(entry);
        if (matched) {
          tr.className = "is-match";
          matchCount += 1;
          if (!firstMatchRow) firstMatchRow = tr;
        }

        const dayScores = Array.isArray(entry.days10) ? entry.days10 : [];
        const minDay = dayScores.length ? Math.min(...dayScores.map(v => Number(v) || 0)) : null;

        // Rank
        const tdRank = document.createElement("td");
        tdRank.className = "extra-num";
        tdRank.textContent = String(entry.rank);
        tr.append(tdRank);

        // Nickname
        const tdNick = document.createElement("td");
        tdNick.textContent = entry.nickname;
        tr.append(tdNick);

        // Round score
        const tdRound = document.createElement("td");
        tdRound.className = "extra-num";
        tdRound.textContent = formatTenths(entry.round10);
        tr.append(tdRound);

        // Opening week days
        days.forEach((_, idx) => {
          const val = Number(dayScores[idx]) || 0;
          const td = document.createElement("td");
          td.className = "extra-num";
          if (minDay !== null && val === minDay) {
            td.classList.add("extra-worst-day");
            const numSpan = document.createElement("span");
            numSpan.textContent = formatTenths(val);
            const srSpan = document.createElement("span");
            srSpan.className = "extra-sr-only";
            srSpan.textContent = t("grades.worstDaySr");
            td.append(numSpan, srSpan);
          } else {
            td.textContent = formatTenths(val);
          }
          tr.append(td);
        });

        // Train
        const tdTrain = document.createElement("td");
        tdTrain.className = "extra-num";
        tdTrain.textContent = formatTenths(entry.train10);
        tr.append(tdTrain);

        // Predict
        const tdPred = document.createElement("td");
        tdPred.className = "extra-num";
        tdPred.textContent = formatTenths(entry.predict10);
        tr.append(tdPred);

        tbody.append(tr);
      }

      while (nextLineIdx < thresholds.length) {
        tbody.append(makeLineRow(thresholds[nextLineIdx].text));
        nextLineIdx += 1;
      }

      if (!query) {
        searchStatus.textContent = "";
      } else if (matchCount > 0) {
        searchStatus.textContent = t("grades.searchFound", { count: matchCount });
        if (scrollToMatch && firstMatchRow) {
          const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
          firstMatchRow.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
        }
      } else {
        searchStatus.textContent = t("grades.searchNone", { query: searchInput.value.trim() });
      }
    }

    function onSearchChange(scrollToMatch) {
      query = searchInput.value.trim().toLowerCase();
      searchClear.hidden = !query;
      renderScatter();
      renderRows(scrollToMatch);
    }

    searchInput.addEventListener("input", () => onSearchChange(true));
    searchClear.addEventListener("click", () => {
      searchInput.value = "";
      onSearchChange(false);
      searchInput.focus();
    });

    renderHeader();
    renderScatter();
    renderRows(false);
  }

  let hostEl = null;
  let renderedRevealRef = Symbol("init");

  function paint() {
    if (!hostEl) return;
    const rev = window.MARKET_REVEAL || null;
    if (rev === renderedRevealRef) return;
    renderedRevealRef = rev;
    hostEl.replaceChildren();
    if (rev) renderRevealed(hostEl, rev);
    else renderPending(hostEl);
  }

  app.on("reveal", () => {
    renderedRevealRef = Symbol("refresh");
    paint();
  });

  app.registerTab({
    id: "grades",
    mount(el) {
      hostEl = el;
      renderedRevealRef = Symbol("mount");
      paint();
    },
    show() {
      paint();
    },
    hide() {},
  });
})();
