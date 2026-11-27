(() => {
  "use strict";

  const tabs = ["brief", "market", "rules", "custom", "grades"];
  const modules = new Map();
  const mounted = new Set();
  const listeners = new Map();
  const missingStrings = new Set();
  const refs = new Map();
  const schedule = window.MARKET_SCHEDULE || {};
  const decisionKey = "market-decision-" + (schedule.round || "s1");
  let activeTab;
  let lastHash;
  let ready = false;

  const state = {
    decision: null,
    decisionText: "",
    precheck: null,
    dayId: window.MARKET_DATA?.days?.[0]?.id ?? null,
    seed: window.MarketSim?.OFFICIAL_SEEDS?.[0] ?? null,
    customDay: null,
  };
  // 已套用的決策檔存在這個瀏覽器（localStorage：重新整理、關掉再開都還在；單獨開的市集頁和嵌在週次頁裡的是同一份）。
  // 2026-11-26 以前存在 sessionStorage，那一份也讀得到。
  try { state.decisionText = localStorage.getItem(decisionKey) || sessionStorage.getItem(decisionKey) || ""; } catch {}
  const embedded = document.documentElement.dataset.embed === "1";

  function t(key, vars) {
    const strings = window.MARKET_STRINGS || {};
    if (!Object.hasOwn(strings, key)) {
      if (!missingStrings.has(key)) {
        missingStrings.add(key);
        console.warn((strings["app.missingString"] || "{key}").replace("{key}", () => key));
      }
      return key;
    }
    return strings[key].replace(/\{(\w+)\}/g, (match, name) => vars?.[name] ?? match);
  }

  function on(name, fn) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    const group = listeners.get(name);
    group.add(fn);
    return () => group.delete(fn);
  }

  function emit(name, value) {
    for (const fn of listeners.get(name) || []) fn(value, state);
  }

  function set(patch) {
    const changed = key => Object.hasOwn(patch, key) && !Object.is(patch[key], state[key]);
    const textChanged = changed("decisionText");
    const decisionChanged = textChanged || changed("decision") || changed("precheck");
    const dayChanged = changed("dayId") || changed("customDay");
    const seedChanged = changed("seed");
    Object.assign(state, patch);
    if (textChanged) {
      try {
        if (state.decisionText) localStorage.setItem(decisionKey, state.decisionText);
        else localStorage.removeItem(decisionKey);
        sessionStorage.removeItem(decisionKey);
      } catch {}
    }
    if (decisionChanged) emit("decision", state.decision);
    if (dayChanged) emit("day", state.dayId);
    if (seedChanged) emit("seed", state.seed);
  }

  function registerTab(module) {
    modules.set(module.id, module);
    if (ready && module.id === activeTab) showTab(activeTab);
  }

  function showTab(id) {
    const { panel } = refs.get(id);
    const module = modules.get(id);
    if (!module) {
      panel.textContent = t("app.unavailable");
      return;
    }
    if (!mounted.has(id)) {
      panel.replaceChildren();
      module.mount(panel);
      mounted.add(id);
    }
    module.show?.();
  }

  function route() {
    const hash = location.hash;
    if (hash === lastHash) return;
    lastHash = hash;
    const requested = hash.slice(1).split("/")[0];
    const id = tabs.includes(requested) ? requested : "brief";
    if (!tabs.includes(requested)) history.replaceState(null, "", "#brief");
    if (id !== activeTab) {
      modules.get(activeTab)?.hide?.();
      activeTab = id;
      for (const [key, { panel, button }] of refs) {
        const selected = key === id;
        panel.hidden = !selected;
        button.setAttribute("aria-selected", selected);
        button.tabIndex = selected ? 0 : -1;
        if (selected) button.classList.add("is-seen");   // 打開過的分頁不再發光
      }
      const selectedButton = refs.get(id).button;
      const bounds = selectedButton.getBoundingClientRect();
      const list = selectedButton.parentElement;
      const viewport = list.getBoundingClientRect();
      list.scrollLeft += Math.min(0, bounds.left - viewport.left) + Math.max(0, bounds.right - viewport.right);
      showTab(id);
      emit("tab", id);
    }
    lastHash = location.hash;
    emit("route", lastHash);
  }

  function go(tabId) {
    if (!tabs.includes(tabId)) return;
    if (location.hash !== "#" + tabId) location.hash = tabId;
    if (ready) route();
  }

  function runDays(decision, days, seeds, onProgress, { signal } = {}) {
    let cancelled = false;
    const checkCancelled = () => {
      if (cancelled || signal?.aborted) throw new DOMException("AbortError", "AbortError");
    };
    const run = async () => {
      const rows = [];
      const total = days.length * seeds.length;
      let completed = 0;
      for (const day of days) {
        const results = [];
        for (const seed of seeds) {
          await new Promise(resolve => setTimeout(resolve, 0));
          checkCancelled();
          const result = window.MarketSim.run(decision, day, seed, { log: "summary" });
          results.push(result);
          completed += 1;
          onProgress?.({ completed, total, day, dayId: day.id, seed, result });
          checkCancelled();
        }
        rows.push({ day, dayId: day.id, results });
      }
      checkCancelled();
      return rows;
    };
    const promise = run();
    promise.cancel = () => { cancelled = true; };
    return promise;
  }

  window.MarketApp = { registerTab, state, set, on, t, go, runDays };

  function init() {
    // The shared i18n script can change the page language before this standalone page starts.
    document.documentElement.lang = "zh-Hant";
    document.title = t("app.documentTitle", { title: t("app.title") });
    document.querySelectorAll("[data-market-text]").forEach(el => {
      el.textContent = t(el.dataset.marketText);
    });
    document.getElementById("market-week").href = schedule.week_url || "../#market";
    const version = window.MarketSim?.VERSION;
    const versionLabel = document.getElementById("market-version");
    versionLabel.hidden = !version;
    if (version) versionLabel.textContent = t("app.version", { version });

    const themeButton = document.getElementById("market-theme");
    const systemTheme = matchMedia("(prefers-color-scheme: dark)");
    const theme = document.documentElement.dataset;
    const isDark = () => theme.theme ? theme.theme === "dark" : systemTheme.matches;
    const paintTheme = () => {
      themeButton.textContent = t(isDark() ? "app.themeLight" : "app.themeDark");
    };
    themeButton.addEventListener("click", () => {
      theme.theme = isDark() ? "light" : "dark";
      try { localStorage.setItem("market-theme", theme.theme); } catch {}
      paintTheme();
      document.dispatchEvent(new CustomEvent("themechange"));
    });
    if (embedded) {
      // 嵌在週次頁裡：深淺色跟著課程網站右上角的按鈕（它在外層的 document 送出 themechange）
      try {
        const outer = window.parent.document;
        outer.addEventListener("themechange", () => {
          const picked = outer.documentElement.dataset.theme;
          const dark = picked ? picked === "dark" : window.parent.matchMedia("(prefers-color-scheme: dark)").matches;
          theme.theme = dark ? "dark" : "light";
          document.dispatchEvent(new CustomEvent("themechange"));
        });
      } catch {}
    }
    systemTheme.addEventListener("change", () => {
      if (!theme.theme) {
        paintTheme();
        document.dispatchEvent(new CustomEvent("themechange"));
      }
    });
    paintTheme();

    const list = document.getElementById("market-tabs");
    const panels = document.getElementById("market-panels");
    list.setAttribute("aria-label", t("app.tabs"));
    for (const id of tabs) {
      const button = document.createElement("button");
      button.type = "button";
      button.id = "market-tab-" + id;
      button.setAttribute("role", "tab");
      // 字有兩層：下面是平常的字，上面是發亮的同一份字（不唸給讀屏聽），樣式只改上層的透明度
      const label = document.createElement("span");
      label.className = "market-tab-label";
      label.textContent = t("tab." + id);
      const glow = document.createElement("span");
      glow.className = "market-tab-glow";
      glow.setAttribute("aria-hidden", "true");
      glow.textContent = label.textContent;
      label.append(glow);
      button.append(label);
      button.style.setProperty("--i", tabs.indexOf(id));
      const panel = document.createElement("section");
      panel.id = "market-panel-" + id;
      panel.className = "market-panel";
      panel.tabIndex = 0;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", button.id);
      button.setAttribute("aria-controls", panel.id);
      button.addEventListener("click", () => go(id));
      list.append(button);
      panels.append(panel);
      refs.set(id, { button, panel });
    }
    list.addEventListener("keydown", event => {
      const index = tabs.indexOf(activeTab);
      const next = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const id = tabs[next];
      go(id);
      refs.get(id).button.focus();
    });
    window.addEventListener("hashchange", route);
    if (embedded) initEmbed(list);
    ready = true;
    route();
    if (schedule.revealed === true) {
      const script = document.createElement("script");
      script.src = "data/reveal.js";
      script.onload = () => emit("reveal", window.MARKET_REVEAL);
      script.onerror = () => {
        const message = document.createElement("p");
        message.setAttribute("role", "status");
        message.textContent = t("app.revealError");
        panels.before(message);
      };
      document.head.append(script);
    }
  }

  /* 嵌在週次頁裡（index.html 開頭的小段程式判斷，網址帶 ?embed=1）：
     - 分頁列右邊多一行小字：第幾回合、引擎版本、「開新分頁」（單獨打開這個網站，畫面比較大）。
     - 內容多高就告訴外層多高（postMessage），外層把 iframe 調成一樣高，所以沒有第二條捲軸。
     - 外層換到別的單元時會通知（market-embed-visible），這裡把目前的分頁收起來（市集的播放會停），回來再顯示。
     - 記住上次停在哪個分頁（這個瀏覽器分頁關掉前），重新整理後回到同一個。 */
  function initEmbed(list) {
    const tabKey = "market-embed-tab";
    const meta = document.createElement("p");
    meta.className = "market-embed-meta";
    const round = document.createElement("span");
    round.textContent = t("app.embedRound");
    const version = document.createElement("span");
    version.className = "market-version";
    version.textContent = window.MarketSim?.VERSION ? t("app.version", { version: window.MarketSim.VERSION }) : "";
    const open = document.createElement("a");
    open.href = location.pathname;
    open.target = "_blank";
    open.rel = "noopener";
    open.textContent = t("app.openTab");
    meta.append(round, version, open);
    list.after(meta);

    if (!tabs.includes(location.hash.slice(1).split("/")[0])) {
      try {
        const saved = sessionStorage.getItem(tabKey);
        if (tabs.includes(saved)) history.replaceState(null, "", "#" + saved);
      } catch {}
    }
    let lastHeight = 0;
    const report = () => {
      const height = Math.ceil(document.body.getBoundingClientRect().height);
      if (height === lastHeight) return;
      lastHeight = height;
      window.parent.postMessage({ type: "market-embed", height }, location.origin);
    };
    new ResizeObserver(report).observe(document.body);
    on("tab", id => {
      open.href = location.pathname + "#" + id;
      try { sessionStorage.setItem(tabKey, id); } catch {}
      report();
    });
    let shown = true;
    window.addEventListener("message", event => {
      if (event.origin !== location.origin || event.source !== window.parent) return;
      if (event.data?.type !== "market-embed-visible" || Boolean(event.data.visible) === shown) return;
      shown = Boolean(event.data.visible);
      const module = mounted.has(activeTab) ? modules.get(activeTab) : null;
      if (shown) module?.show?.();
      else module?.hide?.();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
