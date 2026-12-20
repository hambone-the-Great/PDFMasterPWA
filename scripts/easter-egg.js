/* Signature Easter egg: 5 quick clicks on the invisible bottom-right corner button
   reveal the dancing Carlton. carlton.gif is only fetched when the overlay first opens. */
(function () {
  "use strict";
  if (window.__carltonEggInit) return;
  window.__carltonEggInit = true;

  var GIF_SRC = "/images/carlton.gif";
  var NEEDED = 5;
  var WINDOW_MS = 2500;
  var clicks = [];
  var overlay = null;
  var img = null;
  var closeBtn = null;
  var lastFocus = null;

  var CSS =
    ".carlton-trigger{position:fixed!important;right:0!important;bottom:0!important;left:auto!important;top:auto!important;width:36px!important;height:36px!important;min-width:0!important;min-height:0!important;max-width:36px!important;opacity:0!important;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0!important;margin:0!important;cursor:default!important;transform:none!important;transition:none!important;-webkit-tap-highlight-color:transparent;z-index:35;}" +
    ".carlton-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:rgba(255,255,255,0.45);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);animation:carlton-fade .18s ease-out;}" +
    ".carlton-overlay[hidden]{display:none;}" +
    ".carlton-card{position:relative;background:#fff;border-radius:18px;padding:12px;box-shadow:0 24px 64px rgba(0,0,0,.35),0 2px 8px rgba(0,0,0,.18),0 0 0 1px rgba(15,23,42,.08);max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);box-sizing:border-box;animation:carlton-pop .22s cubic-bezier(.2,.8,.2,1);}" +
    ".carlton-card img{display:block;width:auto;height:auto;max-width:min(350px,calc(100vw - 60px));max-height:calc(100vh - 60px);max-height:calc(100dvh - 60px);border-radius:10px;background:#fff;}" +
    ".carlton-close{position:absolute!important;top:-14px!important;right:-14px!important;left:auto!important;bottom:auto!important;width:34px!important;height:34px!important;min-width:0!important;min-height:0!important;border-radius:50%!important;border:1px solid rgba(15,23,42,.12)!important;background:#fff!important;color:#334155!important;font:600 22px/1 system-ui,sans-serif!important;display:flex!important;align-items:center;justify-content:center;padding:0 0 2px!important;margin:0!important;cursor:pointer!important;box-shadow:0 4px 14px rgba(0,0,0,.25)!important;transform:none!important;transition:none!important;}" +
    ".carlton-close:hover{background:#f1f5f9!important;color:#0f172a!important;transform:none!important;}" +
    ".carlton-close:focus-visible{outline:3px solid #38bdf8;outline-offset:2px;}" +
    "html[data-theme=\"dark\"] .carlton-overlay{background:rgba(2,6,23,0.55);}" +
    "@keyframes carlton-fade{from{opacity:0}to{opacity:1}}" +
    "@keyframes carlton-pop{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:none}}" +
    "@media (prefers-reduced-motion:reduce){.carlton-overlay,.carlton-card{animation:none;}}";

  function build() {
    var style = document.createElement("style");
    style.id = "carlton-egg-style";
    style.textContent = CSS;
    document.head.appendChild(style);

    var trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "carlton-trigger";
    trigger.tabIndex = -1;
    trigger.setAttribute("aria-hidden", "true");
    trigger.addEventListener("click", onTriggerClick);
    document.body.appendChild(trigger);
  }

  function onTriggerClick() {
    var now = Date.now();
    clicks.push(now);
    clicks = clicks.filter(function (t) { return now - t <= WINDOW_MS; });
    if (clicks.length >= NEEDED) {
      clicks = [];
      open();
    }
  }

  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.className = "carlton-overlay";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Dancing Carlton");

    var card = document.createElement("div");
    card.className = "carlton-card";

    img = document.createElement("img");
    img.alt = "Carlton dancing";
    img.width = 350;
    img.height = 496;
    img.decoding = "async";
    // No src yet: the GIF is fetched only when the overlay opens.

    closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "carlton-close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.innerHTML = "&times;";
    closeBtn.addEventListener("click", close);

    card.appendChild(img);
    card.appendChild(closeBtn);
    overlay.appendChild(card);
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
  }

  function open() {
    ensureOverlay();
    if (!overlay.hidden) return;
    lastFocus = document.activeElement;
    if (!img.getAttribute("src")) {
      img.loading = "eager";
      img.src = GIF_SRC;
    }
    overlay.hidden = false;
    closeBtn.focus({ preventScroll: true });
  }

  function close() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    if (lastFocus && lastFocus !== document.body && typeof lastFocus.focus === "function" && !lastFocus.classList.contains("carlton-trigger")) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && overlay && !overlay.hidden) {
      e.stopPropagation();
      close();
    }
  }, true);

  if (document.body) build();
  else document.addEventListener("DOMContentLoaded", build);
})();
