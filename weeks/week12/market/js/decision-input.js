(() => {
  "use strict";

  const app = window.MarketApp;
  const { t, state } = app;
  let parseMessage = "";
  let revision = 0;
  app.on("decision", () => { revision += 1; });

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

  function update(decisionText) {
    let decision = null;
    let precheck = null;
    parseMessage = "";
    if (decisionText.trim()) {
      let parsed;
      try {
        parsed = JSON.parse(decisionText);
      } catch (error) {
        parseMessage = explainSyntax(decisionText, error);
      }
      if (!parseMessage) {
        const sim = window.MarketSim;
        if (sim) {
          const format = sim.validate(parsed);
          if (format.ok) {
            decision = parsed;
            precheck = sim.precheck(parsed);
          } else {
            precheck = { ok: false, format };
          }
        } else {
          parseMessage = t("decision.engineUnavailable");
        }
      }
    }
    app.set({ decisionText, decision, precheck });
  }

  app.decisionInput = function decisionInput(el) {
    const root = document.createElement("div");
    root.className = "market-decision";
    root.innerHTML = `
      <label class="market-field"><span>${t("decision.label")}</span><textarea spellcheck="false" rows="7"></textarea></label>
      <p class="market-muted">${t("decision.drop")}</p>
      <div class="market-actions">
        <label class="market-file-label market-button">
          <span>${t("decision.file")}</span><input type="file" accept=".json,application/json">
        </label>
        <button type="button" data-example="baseline">${t("decision.baseline")}</button>
        <button type="button" data-example="last_year_best">${t("decision.lastYear")}</button>
        <button type="button" class="market-quiet">${t("decision.clear")}</button>
      </div>
      <p class="market-muted">${t("decision.privacy")}</p>
      <div class="market-precheck" aria-live="polite"></div>
      <p class="market-note">${t("decision.notice")}</p>`;
    el.replaceChildren(root);
    const textarea = root.querySelector("textarea");
    const fileInput = root.querySelector("input");
    const status = root.querySelector(".market-precheck");
    const clear = root.querySelector(".market-quiet");

    function paint() {
      if (textarea.value !== state.decisionText) textarea.value = state.decisionText;
      clear.disabled = !state.decisionText;
      textarea.setAttribute("aria-invalid", Boolean(parseMessage || state.precheck?.format?.ok === false));
      status.replaceChildren();
      if (parseMessage) {
        status.textContent = parseMessage;
        return;
      }
      const check = state.precheck;
      if (!check) return;
      if (!check.format.ok) {
        const summary = document.createElement("p");
        summary.textContent = t("decision.formatErrors");
        const list = document.createElement("ul");
        for (const error of check.format.errors) {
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
        group.append(title, value);
        readings.append(group);
      }
      reading(t("decision.format"), t("decision.pass"));
      reading(t("decision.budget"), t("decision.budgetValue", {
        planned: integer.format(check.budget.planned), cap: integer.format(check.budget.cap),
      }), check.budget.ok);
      for (const power of check.power) {
        reading(t("decision.power", { circuit: power.circuit }), t("decision.powerValue", {
          rated: kw(power.rated_kw10), cap: kw(power.cap_kw10),
        }), power.ok);
      }
      status.append(readings);
    }

    function edit(text) {
      const current = ++revision;
      update(text);
      if (revision === current) paint();
    }

    async function read(file) {
      if (!file) return;
      const started = ++revision;
      try {
        const text = await file.text();
        if (started === revision) edit(text);
      } catch {
        if (started === revision) status.textContent = t("decision.readError");
      }
    }

    textarea.addEventListener("input", () => edit(textarea.value));
    fileInput.addEventListener("change", () => {
      read(fileInput.files[0]);
      fileInput.value = "";
    });
    root.addEventListener("dragover", event => {
      if (event.dataTransfer.types.includes("Files")) event.preventDefault();
    });
    root.addEventListener("drop", event => {
      const file = event.dataTransfer.files[0];
      if (!file) return;
      event.preventDefault();
      read(file);
    });
    root.querySelectorAll("[data-example]").forEach(button => {
      const example = window.MARKET_DATA?.[button.dataset.example];
      button.disabled = !example;
      button.addEventListener("click", () => edit(JSON.stringify(example, null, 2)));
    });
    clear.addEventListener("click", () => {
      edit("");
      textarea.focus();
    });
    const off = app.on("decision", paint);
    paint();
    return off;
  };

  if (state.decisionText) update(state.decisionText);
})();
