(() => {
  "use strict";

  /* 決策檔輸入：「市集」和「自訂情境」兩個分頁共用（同一份草稿、同一份已套用的決策檔）。
     2026-11-26 老師：「貼上去後沒看到任何按確定的地方，怎麼知道有沒有存檔、跑的是不是目前這一份」。所以分成兩層：
     - 草稿：輸入區裡的文字。貼上、選檔案、載入範例都只改草稿，馬上檢查（JSON、格式、預審），市集不會跟著變。
     - 已套用：按「套用並重跑」才寫進 MarketApp.state（decisionText、decision、precheck）。市集和自訂情境跑的是這一份，
       也在這時存進這個瀏覽器（app.js）。最下面那一行隨時說明：草稿和已套用的是不是同一份、能不能套用。 */
  const app = window.MarketApp;
  const { t, state } = app;
  const atKey = "market-decision-at-" + ((window.MARKET_SCHEDULE || {}).round || "s1");
  const painters = new Set();
  const watchers = new Set();
  let draft = state.decisionText || "";
  let draftCheck = null;
  let appliedAt = 0;
  let fileError = "";
  let reading = 0;

  function explainSyntax(text, error) {
    const message = error.message;
    const nearEnd = /end of (?:JSON|data)|unterminated/i.test(message);
    const offset = message.match(/\bposition (\d+)/i);
    const line = message.match(/\bline (\d+)/i);
    let position = offset ? Number(offset[1]) : text.length;
    if (!offset && !nearEnd) {
      // Chromium omits the offset for some unknown tokens. Skip lexically valid tokens to locate the error.
      const token = /\s+|"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\],:]/y;
      let previous;
      while (token.lastIndex < text.length) {
        position = token.lastIndex;
        const match = token.exec(text);
        if (!match) break;
        const current = match[0].trim();
        if (!current) continue;
        if (previous === ":" && (current === "}" || current === "]" || current === ",")) break;
        previous = current;
      }
    }
    const lineNumber = line ? Number(line[1]) : text.slice(0, Math.max(0, position)).split(/\r\n|\n|\r/).length;
    let reason = "token";
    if (nearEnd) reason = "end";
    else if (/property name|double.quoted|JSON key/i.test(message)) reason = "key";
    else if (/after JSON|after top-level/i.test(message)) reason = "extra";
    else if (/escape|control character|string literal/i.test(message)) reason = "string";
    else if (/number|digit|exponent|decimal/i.test(message)) reason = "number";
    else if (/expected|after property|after array/i.test(message)) reason = "separator";
    return t("decision.json", { line: lineNumber, reason: t("decision.json." + reason) });
  }

  // 檢查一段文字，不改任何狀態。precheck 有兩種：格式沒過是 { ok: false, format }，格式過了是引擎的預審結果。
  function check(text) {
    const out = { empty: !text.trim(), parseMessage: "", decision: null, precheck: null };
    if (out.empty) return out;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      out.parseMessage = explainSyntax(text, error);
      return out;
    }
    const sim = window.MarketSim;
    if (!sim) {
      out.parseMessage = t("decision.engineUnavailable");
      return out;
    }
    const format = sim.validate(parsed);
    if (format.ok) {
      out.decision = parsed;
      out.precheck = sim.precheck(parsed);
    } else {
      out.precheck = { ok: false, format };
    }
    return out;
  }

  const invalid = result => Boolean(result.parseMessage) || Boolean(result.precheck && !result.precheck.format.ok);
  const same = () => draft.trim() === (state.decisionText || "").trim();

  function refresh() {
    for (const paint of painters) paint();
    for (const fn of watchers) fn();
  }

  function setDraft(text) {
    draft = text;
    draftCheck = check(draft);
    fileError = "";
    refresh();
  }

  // 把草稿變成「已套用」：市集和自訂情境從這一刻起用這一份。清空的草稿＝改回範本方案。
  function apply() {
    if (invalid(draftCheck) || same()) return false;
    const empty = draftCheck.empty;
    if (empty) draft = "";
    appliedAt = empty ? 0 : Date.now();
    try {
      if (appliedAt) localStorage.setItem(atKey, String(appliedAt));
      else localStorage.removeItem(atKey);
    } catch {}
    app.set({ decisionText: draft, decision: draftCheck.decision, precheck: draftCheck.precheck });
    refresh();
    return true;
  }

  function timeLabel(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    const hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return d.toDateString() === new Date().toDateString() ? hm : (d.getMonth() + 1) + "/" + d.getDate() + " " + hm;
  }

  // 給分頁用：草稿有沒有還沒套用的修改、上次套用的時間
  app.decisionDraft = {
    dirty: () => !same(),
    appliedLabel: () => timeLabel(appliedAt),
    on(fn) { watchers.add(fn); return () => watchers.delete(fn); },
  };

  /* options.onApplied()：套用成功之後（市集分頁用來收起編輯區）。options.onClose：有給就多一顆「收起」。
     回傳取消訂閱的函式，另外帶 focus()（把游標放進輸入區）。 */
  app.decisionInput = function decisionInput(el, options = {}) {
    const host = document.createElement("div");
    host.className = "market-decision-host";
    host.innerHTML = `
      <div class="market-decision">
        <div class="market-decision-edit">
          <label class="market-field"><span>${t("decision.label")}</span><textarea spellcheck="false" rows="10" autocomplete="off" autocapitalize="off"></textarea></label>
          <div class="market-actions">
            <label class="market-file-label market-button">
              <span>${t("decision.file")}</span><input type="file" accept=".json,application/json">
            </label>
            <button type="button" data-example="baseline">${t("decision.baseline")}</button>
            <button type="button" data-example="last_year_best">${t("decision.lastYear")}</button>
            <button type="button" class="market-quiet" data-act="clear">${t("decision.clear")}</button>
          </div>
          <p class="market-muted">${t("decision.drop")}${t("decision.privacy")}</p>
        </div>
        <div class="market-decision-check">
          <p class="market-decision-k">${t("decision.checkHeading")}</p>
          <div class="market-precheck" aria-live="polite"></div>
          <p class="market-note">${t("decision.notice")}</p>
        </div>
        <div class="market-apply">
          <button type="button" class="market-primary" data-act="apply"></button>
          <button type="button" class="market-quiet" data-act="revert" hidden>${t("decision.revert")}</button>
          ${options.onClose ? `<button type="button" class="market-quiet" data-act="close">${t("decision.close")}</button>` : ""}
          <p class="market-apply-state" role="status"></p>
        </div>
      </div>`;
    el.replaceChildren(host);
    const root = host.firstElementChild;
    const textarea = root.querySelector("textarea");
    const fileInput = root.querySelector("input[type=file]");
    const status = root.querySelector(".market-precheck");
    const clear = root.querySelector('[data-act="clear"]');
    const applyButton = root.querySelector('[data-act="apply"]');
    const revert = root.querySelector('[data-act="revert"]');
    const stateLine = root.querySelector(".market-apply-state");

    function paintCheck(result) {
      status.replaceChildren();
      const message = fileError || result.parseMessage;
      if (message) {
        status.textContent = message;
        return;
      }
      const precheck = result.precheck;
      if (!precheck) {
        const hint = document.createElement("p");
        hint.className = "market-muted";
        hint.textContent = t("decision.checkEmpty");
        status.append(hint);
        return;
      }
      if (!precheck.format.ok) {
        const summary = document.createElement("p");
        summary.textContent = t("decision.formatErrors");
        const list = document.createElement("ul");
        for (const error of precheck.format.errors) {
          const item = document.createElement("li");
          item.textContent = t("decision.path", {
            path: error.path || t("decision.root"),
            message: error.msg,
          });
          list.append(item);
        }
        status.append(summary, list);
        return;
      }
      const integer = new Intl.NumberFormat("zh-TW");
      const kw = value => (value / 10).toFixed(1);
      const readings = document.createElement("dl");
      readings.className = "market-readings";
      function reading(label, amount, ok = true) {
        const group = document.createElement("div");
        const title = document.createElement("dt");
        const value = document.createElement("dd");
        title.textContent = label;
        value.textContent = ok ? amount : t("decision.amountFail", { amount });
        if (!ok) group.dataset.fail = "";
        group.append(title, value);
        readings.append(group);
      }
      reading(t("decision.format"), t("decision.pass"));
      reading(t("decision.budget"), t("decision.budgetValue", {
        planned: integer.format(precheck.budget.planned), cap: integer.format(precheck.budget.cap),
      }), precheck.budget.ok);
      for (const power of precheck.power) {
        reading(t("decision.power", { circuit: power.circuit }), t("decision.powerValue", {
          rated: kw(power.rated_kw10), cap: kw(power.cap_kw10),
        }), power.ok);
      }
      status.append(readings);
    }

    function paint() {
      if (textarea.value !== draft) textarea.value = draft;
      const result = draftCheck;
      const bad = invalid(result) || Boolean(fileError);
      const over = !bad && Boolean(result.precheck) && !result.precheck.ok;
      const isSame = same();
      const hasApplied = Boolean((state.decisionText || "").trim());
      clear.disabled = !draft;
      textarea.setAttribute("aria-invalid", invalid(result));
      paintCheck(result);

      let key;
      let tone = "pending";
      let label = t("decision.apply");
      if (bad) {
        key = "decision.state.invalid";
        tone = "warn";
      } else if (isSame && result.empty) {
        key = "decision.state.empty";
        tone = "";
      } else if (isSame) {
        key = over ? "decision.state.sameOver" : "decision.state.same";
        tone = over ? "warn" : "done";
        label = t("decision.applied");
      } else if (result.empty) {
        key = "decision.state.emptyApplied";
        label = t("decision.useBaseline");
      } else if (over) {
        key = "decision.state.over";
        tone = "warn";
      } else {
        key = hasApplied ? "decision.state.changed" : "decision.state.ready";
      }
      const time = timeLabel(appliedAt);
      applyButton.textContent = label;
      applyButton.disabled = bad || isSame;
      revert.hidden = isSame || !hasApplied;
      stateLine.textContent = t(key, { time: time ? t("decision.time", { time }) : "" });
      root.dataset.state = tone;
    }

    function doApply() {
      if (apply()) options.onApplied?.();
    }

    async function read(file) {
      if (!file) return;
      const started = ++reading;
      try {
        const text = await file.text();
        if (started === reading) setDraft(text);
      } catch {
        if (started === reading) {
          fileError = t("decision.readError");
          refresh();
        }
      }
    }

    textarea.addEventListener("input", () => setDraft(textarea.value));
    textarea.addEventListener("paste", event => {
      // 貼上的是一整份決策檔：直接取代輸入區原本的內容（不用先全選）。貼的是片段就照一般的貼上。
      const text = event.clipboardData?.getData("text/plain");
      if (!text) return;
      let whole = false;
      try {
        const value = JSON.parse(text);
        whole = Boolean(value) && typeof value === "object" && !Array.isArray(value) && "stalls" in value;
      } catch {}
      if (!whole) return;
      event.preventDefault();
      setDraft(text);
      textarea.scrollTop = 0;
      textarea.setSelectionRange(0, 0);
    });
    textarea.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        doApply();
      }
    });
    fileInput.addEventListener("change", () => {
      read(fileInput.files[0]);
      fileInput.value = "";
    });
    root.addEventListener("dragover", event => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      root.classList.add("is-drop");
    });
    root.addEventListener("dragleave", event => {
      if (!root.contains(event.relatedTarget)) root.classList.remove("is-drop");
    });
    root.addEventListener("drop", event => {
      root.classList.remove("is-drop");
      const file = event.dataTransfer.files[0];
      if (!file) return;
      event.preventDefault();
      read(file);
    });
    root.querySelectorAll("[data-example]").forEach(button => {
      const example = window.MARKET_DATA?.[button.dataset.example];
      button.disabled = !example;
      button.addEventListener("click", () => setDraft(JSON.stringify(example, null, 2)));
    });
    clear.addEventListener("click", () => {
      setDraft("");
      textarea.focus();
    });
    applyButton.addEventListener("click", doApply);
    revert.addEventListener("click", () => setDraft(state.decisionText || ""));
    root.querySelector('[data-act="close"]')?.addEventListener("click", () => options.onClose());

    painters.add(paint);
    const offDecision = app.on("decision", paint);
    paint();
    const off = () => {
      painters.delete(paint);
      offDecision();
    };
    off.focus = () => textarea.focus({ preventScroll: true });
    return off;
  };

  // 瀏覽器裡存著上次套用的那一份（app.js 讀回來的文字）：重新檢查一次，讓市集一開就用它。
  // 存著的文字現在過不了格式檢查（例如舊版存的）就不算已套用，留在輸入區當草稿讓使用者修。
  draftCheck = check(draft);
  if (state.decisionText) {
    if (invalid(draftCheck)) {
      app.set({ decisionText: "", decision: null, precheck: null });
    } else {
      try { appliedAt = Number(localStorage.getItem(atKey)) || 0; } catch {}
      app.set({ decision: draftCheck.decision, precheck: draftCheck.precheck });
    }
  }
})();
