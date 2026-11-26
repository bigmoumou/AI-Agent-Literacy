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
  try { state.decisionText = sessionStorage.getItem(decisionKey) || ""; } catch {}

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
        if (state.decisionText) sessionStorage.setItem(decisionKey, state.decisionText);
        else sessionStorage.removeItem(decisionKey);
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
    document.getElementById("market-week").href = schedule.week_url || "../";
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
      button.textContent = t("tab." + id);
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

  document.addEventListener("DOMContentLoaded", init);
})();
