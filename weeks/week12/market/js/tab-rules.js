(() => {
  "use strict";

  const app = window.MarketApp;
  const { t } = app;
  const kinds = {
    rule: "rule", rules: "rule", regulation: "rule", regulations: "rule", "規章": "rule",
    notice: "notice", announcement: "notice", "公告": "notice",
    case: "case", cases: "case", precedent: "case", "判例": "case",
    guide: "guide", data: "guide", "說明": "guide",
  };
  const headings = "h1,h2,h3,h4,h5,h6";
  const slug = text => text.normalize("NFC").trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-|-$/g, "");
  const url = (id, anchor) => "#rules/" + encodeURIComponent(id) + (anchor ? "/" + encodeURIComponent(anchor) : "");
  const decode = value => {
    try { return decodeURIComponent(value); } catch { return value; }
  };

  app.registerTab({
    id: "rules",
    mount(el) {
      const docs = Object.entries(window.MARKET_DATA?.docs || {})
        .filter(([id, doc]) => id !== "brief" && doc.kind !== "brief")
        .sort(([, a], [, b]) => (a.order ?? Infinity) - (b.order ?? Infinity));
      if (!docs.length) {
        el.textContent = t("app.unavailable");
        return;
      }
      el.innerHTML = `
        <div class="market-rules-tools">
          <label class="market-field"><span>${t("rules.search")}</span><input type="search"></label>
          <button type="button" class="market-quiet">${t("rules.print")}</button>
        </div>
        <div class="market-search-results" hidden>
          <p role="status"></p>
          <ul></ul>
        </div>
        <div class="market-rules">
          <nav class="market-doc-links" aria-label="${t("rules.documents")}"></nav>
          <label class="market-field market-doc-select"><span>${t("rules.documents")}</span><select></select></label>
          <div class="market-documents"></div>
        </div>`;
      const nav = el.querySelector("nav");
      const select = el.querySelector("select");
      const reader = el.querySelector(".market-documents");
      const search = el.querySelector("input");
      const results = el.querySelector(".market-search-results");
      const list = results.querySelector("ul");
      const records = new Map();
      const searchable = [];

      for (const [id, doc] of docs) {
        const kind = t("rules.kind." + (kinds[doc.kind] || "guide"));
        const metadata = [kind, doc.date].filter(Boolean).join("・");
        const link = document.createElement("a");
        link.href = url(id);
        const title = document.createElement("span");
        title.textContent = doc.title;
        const detail = document.createElement("small");
        detail.textContent = metadata;
        link.append(title, detail);
        nav.append(link);
        select.add(new Option([doc.title, metadata].join("・"), id));

        const article = document.createElement("article");
        article.className = "market-document";
        article.hidden = true;
        article.innerHTML = doc.html;
        const hadHeading = article.querySelector("h1,h2");
        for (const section of article.querySelectorAll("h1,h2,h3,h4,h5")) {
          const level = Math.max(3, Number(section.tagName[1]) + 1);
          const heading = document.createElement("h" + level);
          for (const attr of section.attributes) heading.setAttribute(attr.name, attr.value);
          heading.append(...section.childNodes);
          section.replaceWith(heading);
        }
        const aliases = new Map();
        const fragments = new Map();
        let anchor;
        for (const node of article.querySelectorAll(headings + ",p,li,pre,td,th")) {
          const text = Array.from(node.childNodes)
            .filter(child => !child.matches?.("p,ul,ol,pre"))
            .map(child => child.textContent).join("").replace(/\s+/g, " ").trim();
          if (node.matches(headings)) {
            const original = node.id;
            const articleNumber = text.match(/^第\s*(\d+)\s*條/u);
            const base = articleNumber ? "第-" + articleNumber[1] + "-條" : slug(text) || "section";
            anchor = base;
            for (let i = 2; aliases.has(anchor); i += 1) anchor = base + "-" + i;
            aliases.set(anchor, node);
            if (original && !aliases.has(original)) aliases.set(original, node);
            node.id = "market-doc-" + id + "-" + anchor;
            node.tabIndex = -1;
            if (original) fragments.set("#" + original, url(id, anchor));
            const permalink = document.createElement("a");
            permalink.className = "market-anchor";
            permalink.href = url(id, anchor);
            permalink.setAttribute("aria-label", t("rules.sectionLink", { heading: text }));
            permalink.textContent = "#";
            node.append(" ", permalink);
          }
          if (text) {
            searchable.push({ id, title: doc.title, anchor, text, normalized: text.toLowerCase() });
          }
        }
        article.querySelectorAll("a[href^='#']").forEach(link => {
          const target = fragments.get(decode(link.getAttribute("href")));
          if (target) link.href = target;
        });
        article.querySelectorAll("table").forEach(table => {
          const wrap = table.closest(".table-wrap") || document.createElement("div");
          wrap.classList.add("market-table-scroll");
          wrap.tabIndex = 0;
          if (!wrap.contains(table)) {
            table.before(wrap);
            wrap.append(table);
          }
        });
        const header = document.createElement("header");
        header.className = "market-document-title";
        const heading = document.createElement("h2");
        heading.textContent = doc.title;
        heading.tabIndex = -1;
        const date = document.createElement("p");
        date.textContent = metadata;
        header.append(heading, date);
        article.prepend(header);
        const titleAnchor = slug(doc.title) || "section";
        if (!hadHeading && !aliases.has(titleAnchor)) aliases.set(titleAnchor, heading);
        reader.append(article);
        records.set(id, { link, article, aliases });
      }

      function show(hash) {
        const [tab, docId, fragment] = hash.slice(1).split("/").map(decode);
        if (tab !== "rules") return;
        const selected = records.has(docId) ? docId : docs[0][0];
        for (const [id, { link, article }] of records) {
          article.hidden = id !== selected;
          if (id === selected) link.setAttribute("aria-current", "page");
          else link.removeAttribute("aria-current");
        }
        select.value = selected;
        const target = records.get(selected).aliases.get(fragment);
        if (target) {
          requestAnimationFrame(() => {
            if (location.hash === hash) {
              target.focus({ preventScroll: true });
              target.scrollIntoView({ block: "start" });
            }
          });
        }
      }

      select.addEventListener("change", () => { location.hash = url(select.value); });
      el.querySelector("button").addEventListener("click", () => window.print());
      search.addEventListener("input", () => {
        const query = search.value.trim().toLowerCase();
        results.hidden = !query;
        list.replaceChildren();
        if (!query) return;
        const matches = searchable.filter(entry => entry.normalized.includes(query));
        results.querySelector("p").textContent = matches.length
          ? t("rules.matches", { count: matches.length })
          : t("rules.empty");
        for (const match of matches) {
          const item = document.createElement("li");
          const link = document.createElement("a");
          const paragraph = document.createElement("p");
          link.href = url(match.id, match.anchor);
          link.className = "market-link";
          link.textContent = match.title;
          paragraph.textContent = match.text;
          item.append(link, paragraph);
          list.append(item);
        }
      });
      app.on("route", show);
      show(location.hash);
    },
  });
})();
