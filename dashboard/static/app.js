/* Harbor & Pine dashboard — minimal vanilla JS to back the page interactions.
   All data comes from /dash endpoints that are friendly to fetch. */

(function () {
  "use strict";

  var DASH = "/dash";
  var THEME_KEY = "dash-theme";

  // ---------- Theme ----------
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem(THEME_KEY, t);
      document.cookie = THEME_KEY + "=" + t + ";path=/dash/;max-age=31536000;samesite=lax";
    } catch (e) {}
  }

  function bindTheme() {
    var btn = document.querySelector('[data-act="theme"]');
    if (btn) {
      btn.addEventListener("click", function () {
        applyTheme(currentTheme() === "dark" ? "light" : "dark");
      });
    }
  }

  // ---------- Sidebar ----------
  function bindSidebar() {
    var sidebar = document.getElementById("sidebar");
    if (!sidebar) return;
    var openBtn = document.querySelector('[data-act="open-sidebar"]');
    var closeBtn = document.querySelector('[data-act="close-sidebar"]');
    function setOpen(open) {
      if (!sidebar) return;
      if (open) {
        sidebar.classList.remove("closed");
        sidebar.classList.add("open");
        if (openBtn) openBtn.hidden = true;
      } else {
        sidebar.classList.remove("open");
        sidebar.classList.add("closed");
        if (openBtn) openBtn.hidden = false;
      }
    }
    if (closeBtn) closeBtn.addEventListener("click", function () { setOpen(false); });
    if (openBtn) openBtn.addEventListener("click", function () { setOpen(true); });
  }

  // ---------- Global search ----------
  function bindSearch() {
    var input = document.getElementById("global-search-input");
    var resultsBox = document.getElementById("global-search-results");
    if (!input || !resultsBox) return;

    var timer = null;
    input.addEventListener("input", function () {
      clearTimeout(timer);
      var q = input.value.trim();
      timer = setTimeout(function () {
        if (!q) {
          resultsBox.hidden = true;
          resultsBox.innerHTML = "";
          return;
        }
        fetch(DASH + "/search?q=" + encodeURIComponent(q), { headers: { Accept: "application/json" } })
          .then(function (r) { return r.json(); })
          .then(function (data) {
            var results = data.results || [];
            if (!results.length) {
              resultsBox.innerHTML =
                '<p class="px-3 py-4 text-center text-sm">No results for “' + esc(q) + '”.</p>';
            } else {
              resultsBox.innerHTML = results.map(function (r) {
                var target =
                  r.type === "ticket"
                    ? DASH + "/tickets?selected=" + r.id.replace("ticket-", "")
                    : DASH + "/knowledge-base?entry=" + r.id.replace("entry-", "");
                return (
                  '<a href="' + target + '" class="flex w-full items-center justify-between gap-3 border-b border-border/50 px-3 py-2.5 text-left text-sm hover:bg-muted/60 last:border-0">' +
                  '<div class="min-w-0"><p class="truncate font-medium">' + esc(r.title) + "</p>" +
                  '<p class="truncate text-xs text-muted-foreground">' + esc(r.subtitle) + "</p></div>" +
                  "<div class=\"flex shrink-0 items-center gap-2\">" +
                  '<span class="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">' + (r.type === "ticket" ? "Ticket" : "Doc") + "</span>" +
                  "</div></a>"
                );
              }).join("");
            }
            resultsBox.hidden = false;
          })
          .catch(function () {});
      }, 200);
    });

    document.addEventListener("mousedown", function (event) {
      var box = document.getElementById("global-search");
      if (box && !box.contains(event.target)) {
        resultsBox.hidden = true;
      }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && resultsBox && !resultsBox.hidden) resultsBox.hidden = true;
    });
  }

  function esc(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- Header back / forward ----------
  function bindHistoryNav() {
    var back = document.querySelector('[data-act="back"]');
    var forward = document.querySelector('[data-act="forward"]');
    var eventsBtn = document.querySelector('[data-act="events"]');
    if (back) back.addEventListener("click", function () { history.back(); });
    if (forward) forward.addEventListener("click", function () { history.forward(); });
    if (eventsBtn) eventsBtn.addEventListener("click", function () { location.href = DASH + "/events"; });
  }

  // ---------- Tickets: click a row opens that conversation ----------
  function bindTickets() {
    var rows = document.querySelectorAll("[data-ticket-row]");
    rows.forEach(function (row) {
      row.addEventListener("click", function () {
        location.href = DASH + "/tickets?selected=" + row.getAttribute("data-ticket-id");
      });
    });
  }

  // ---------- Events: check inbox now ----------
  function bindEvents() {
    var btn = document.getElementById("check-inbox");
    var label = document.getElementById("check-inbox-label");
    if (!btn) return;
    btn.addEventListener("click", function () {
      btn.disabled = true;
      if (label) label.textContent = "Checking...";
      fetch(DASH + "/poll", { method: "POST" })
        .then(function () { location.reload(); })
        .catch(function () {
          btn.disabled = false;
          if (label) label.textContent = "Check inbox now";
        });
    });
  }

  // ---------- Knowledge base: select + save ----------
  function bindKnowledgeBase() {
    var saveBtn = document.getElementById("kb-save");
    var entryButtons = document.querySelectorAll("[data-entry-id]");

    entryButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        location.href = DASH + "/knowledge-base?entry=" + btn.getAttribute("data-entry-id");
      });
    });

    if (!saveBtn) return;
    var titleField = document.getElementById("kb-title");
    var contentField = document.getElementById("kb-content");
    var saved = document.getElementById("kb-saved");
    var currentEntry = entryButtons.length ? parseInt(entryButtons[0].getAttribute("data-entry-id"), 10) : null;

    var visibleSelected = document.querySelector("[data-entry-selected='true']");
    if (visibleSelected) {
      var matches = document.querySelectorAll("[data-entry-id]");
      matches.forEach(function (m) {
        if (m.getAttribute("data-entry-selected") === "true") currentEntry = parseInt(m.getAttribute("data-entry-id"), 10);
      });
    }

    saveBtn.addEventListener("click", function () {
      if (currentEntry == null || !titleField || !contentField) return;
      fetch(DASH + "/knowledge-base/" + currentEntry, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: titleField.value, content: contentField.value }),
      })
        .then(function (r) { return r.json(); })
        .then(function () {
          if (saved) {
            saved.classList.remove("hidden");
            setTimeout(function () { saved.classList.add("hidden"); }, 2500);
          }
        })
        .catch(function () {});
    });
  }

  // ---------- Boot ----------
  document.addEventListener("DOMContentLoaded", function () {
    bindTheme();
    bindSidebar();
    bindSearch();
    bindHistoryNav();
    bindTickets();
    bindEvents();
    bindKnowledgeBase();
  });
})();