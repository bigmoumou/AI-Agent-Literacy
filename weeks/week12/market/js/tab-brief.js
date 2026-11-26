(() => {
  "use strict";

  const { registerTab, t } = window.MarketApp;
  registerTab({
    id: "brief",
    mount(el) {
      const schedule = window.MARKET_SCHEDULE || {};
      el.innerHTML = `
        <div class="market-brief">
          <aside class="market-brief-aside">
            <dl class="market-dates">
              <div><dt>${t("brief.deadline")}</dt><dd data-date="deadline_r1"></dd></div>
              <div><dt>${t("brief.reveal")}</dt><dd data-date="reveal_r1"></dd></div>
            </dl>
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
        el.textContent = schedule[el.dataset.date] || t("brief.pending");
      });
      el.querySelector(".market-download").href = schedule.starter_url || "../files/market-starter.zip";
    },
  });
})();
