(() => {
  "use strict";

  const { registerTab, t } = window.MarketApp;
  registerTab({
    id: "brief",
    mount(el) {
      const schedule = window.MARKET_SCHEDULE || {};
      // 截止和揭曉的時間：config/schedule.js 有填才出現那一列。沒填時原本會寫「老師上課時公布」，
      // 老師 2026-11-27 看了說「不需要」，所以沒填就整列不放。
      const dates = [["brief.deadline", "deadline_r1"], ["brief.reveal", "reveal_r1"]]
        .filter(([, field]) => String(schedule[field] || "").trim());
      const dateRows = dates.map(([key, field]) => `<div><dt>${t(key)}</dt><dd data-date="${field}"></dd></div>`).join("");
      el.innerHTML = `
        <div class="market-brief">
          <aside class="market-brief-aside">
            ${dates.length ? `<dl class="market-dates">${dateRows}</dl>` : ""}
            <a class="market-button market-download" download>${t("brief.download")}</a>
            <nav class="market-brief-links" aria-label="${t("brief.links")}">
              <a class="market-link" href="#market">${t("tab.market")}</a>
              <a class="market-link" href="#rules">${t("tab.rules")}</a>
              <a class="market-link" href="#grades">${t("tab.grades")}</a>
            </nav>
          </aside>
          <article class="market-document"></article>
        </div>`;
      const article = el.querySelector("article");
      const brief = window.MARKET_DATA?.docs?.brief;
      if (brief?.html) article.innerHTML = brief.html;
      else article.textContent = t("app.unavailable");
      article.querySelectorAll("table").forEach(table => {
        const wrap = table.closest(".table-wrap") || document.createElement("div");
        wrap.classList.add("market-table-scroll");
        wrap.tabIndex = 0;
        if (!wrap.contains(table)) {
          table.before(wrap);
          wrap.append(table);
        }
      });
      el.querySelectorAll("[data-date]").forEach(el => {
        el.textContent = String(schedule[el.dataset.date]).trim();
      });
      el.querySelector(".market-download").href = schedule.starter_url || "../files/market-starter.zip";
    },
  });
})();
