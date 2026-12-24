/*
 * PDF Master — legacy *.azurewebsites.net domain deprecation.
 *
 * Runs ONLY when the page is served from a host ending in ".azurewebsites.net".
 * localhost, 127.0.0.1, and pdf-master.org are never affected.
 *
 *   MODE = "redirect" (default): unregister the old Service Worker(s), clear the old
 *          caches, and send the visitor to the same page on https://pdf-master.org
 *          (path, query string, and hash are preserved).
 *   MODE = "banner": keep the old address working and show a dismissible notice at the
 *          top of the page that links to https://pdf-master.org.
 *
 * The destination origin is hardcoded. Nothing from the URL (query, hash, path) can
 * change which site the visitor is sent to.
 */
(function () {
  "use strict";

  const MODE = "redirect"; // "redirect" | "banner"
  // Keep MODE in sync with LEGACY_REDIRECT_MODE in /sw.js (the Service Worker breakout on the old host only runs in "redirect" mode).
  const CANONICAL_ORIGIN = "https://pdf-master.org";
  const LEGACY_HOST_SUFFIX = ".azurewebsites.net";
  const CLEANUP_TIMEOUT_MS = 2500; // never let a slow SW unregister block the redirect
  const DISMISS_KEY = "pdfmaster_domain_banner_dismissed";

  function IsLegacyHost(hostname) {
    return typeof hostname === "string" && hostname.toLowerCase().endsWith(LEGACY_HOST_SUFFIX);
  }

  // Always CANONICAL_ORIGIN + path + query + hash. The path is forced to start with a single "/".
  function BuildCanonicalUrl(loc) {
    let path = String((loc && loc.pathname) || "/");
    path = "/" + path.replace(/^[/\\]+/, "");
    return CANONICAL_ORIGIN + path + String((loc && loc.search) || "") + String((loc && loc.hash) || "");
  }

  function WithTimeout(promise, ms) {
    return new Promise(function (resolve) {
      const timer = setTimeout(resolve, ms);
      Promise.resolve(promise).then(
        function () { clearTimeout(timer); resolve(); },
        function () { clearTimeout(timer); resolve(); }
      );
    });
  }

  async function CleanUpLegacyOrigin() {
    // Unregister first, then clear caches, so a still-active old worker can't re-create its cache.
    try {
      if ("serviceWorker" in navigator && navigator.serviceWorker.getRegistrations) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(function (reg) { return reg.unregister().catch(function () {}); }));
      }
    } catch (e) { /* ignore */ }
    try {
      if (window.caches && typeof caches.keys === "function") {
        const keys = await caches.keys();
        await Promise.all(keys.map(function (key) { return caches.delete(key).catch(function () {}); }));
      }
    } catch (e) { /* ignore */ }
  }

  async function ClearCaches() {
    try {
      if (window.caches && typeof caches.keys === "function") {
        const keys = await caches.keys();
        await Promise.all(keys.map(function (key) { return caches.delete(key).catch(function () {}); }));
      }
    } catch (e) { /* ignore */ }
  }

  async function RedirectToCanonical() {
    await WithTimeout(CleanUpLegacyOrigin(), CLEANUP_TIMEOUT_MS);
    // An old worker that was still installing/fetching can re-create its cache after the first
    // clear; sweep once more right before leaving (bounded, so it can't block the redirect).
    await WithTimeout(ClearCaches(), 500);
    window.location.replace(BuildCanonicalUrl(window.location));
  }

  function IsDismissed() {
    try { return sessionStorage.getItem(DISMISS_KEY) === "1"; } catch (e) { return false; }
  }

  function ShowBanner() {
    if (!document.body || document.getElementById("domainRedirectBanner") || IsDismissed()) return;

    const banner = document.createElement("div");
    banner.id = "domainRedirectBanner";
    banner.className = "domain-redirect-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "PDF Master has moved");

    const text = document.createElement("p");
    text.className = "domain-redirect-banner-text";
    text.textContent = "PDF Master has moved to ";
    const strong = document.createElement("strong");
    strong.textContent = "pdf-master.org";
    text.appendChild(strong);
    text.appendChild(document.createTextNode(". Please update your bookmarks. PDFs saved on this old address stay in this browser and won't appear on pdf-master.org."));

    const link = document.createElement("a");
    link.className = "domain-redirect-banner-link";
    link.href = BuildCanonicalUrl(window.location);
    link.textContent = "Go to pdf-master.org";

    const close = document.createElement("button");
    close.type = "button";
    close.className = "domain-redirect-banner-close";
    close.setAttribute("aria-label", "Dismiss this notice");
    close.title = "Dismiss";
    close.textContent = "\u00d7";
    close.addEventListener("click", function () {
      banner.remove();
      try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch (e) { /* ignore */ }
    });

    banner.appendChild(text);
    banner.appendChild(link);
    banner.appendChild(close);
    document.body.insertBefore(banner, document.body.firstChild);
  }

  function WhenBodyReady(fn) {
    if (document.body) fn();
    else document.addEventListener("DOMContentLoaded", fn, { once: true });
  }

  // Read-only test hook (no way to change MODE or the destination from outside).
  window.__PDFMasterDomainRedirect = Object.freeze({
    mode: MODE,
    canonicalOrigin: CANONICAL_ORIGIN,
    isLegacyHost: IsLegacyHost,
    buildCanonicalUrl: BuildCanonicalUrl
  });

  if (!IsLegacyHost(window.location.hostname)) return;

  if (MODE === "banner") {
    WhenBodyReady(ShowBanner);
    return;
  }

  // "redirect" (anything other than "banner" is treated as redirect).
  // Tell sw-update.js not to re-register the Service Worker we are about to remove.
  window.__PDFMasterLegacyRedirect = true;
  RedirectToCanonical();
})();
