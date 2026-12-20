/************************************************************************************************************
 *  PDF Master PWA — App Info & Updates page (app-info.htm).
 *  Works standalone and inside the in-app #iframe_main resource viewer.
 *    - App Version / Build Date from scripts/app-version.js
 *    - Service Worker Version queried LIVE from the controlling worker via
 *      postMessage({ type: "GET_VERSION" }) + MessageChannel; falls back to caches.keys()
 *      (older workers such as v13 do not answer GET_VERSION).
 *    - "Check for Updates": reg.update() -> if a new worker is waiting, post SKIP_WAITING,
 *      wait for controllerchange, reload the top window so the update applies immediately.
 *    - "Force Refresh": unregister service workers + delete pdf-master caches, then reload.
 *      IndexedDB (saved PDFs) is never touched.
 ************************************************************************************************************/
(function () {
  "use strict";

  var CACHE_PREFIX = /^pdf-master-cache-/i;
  var VERSION_QUERY_TIMEOUT_MS = 2500;
  var INSTALL_WAIT_TIMEOUT_MS = 20000;
  var CONTROLLER_CHANGE_TIMEOUT_MS = 6000;

  var $ = function (id) { return document.getElementById(id); };
  var hasSW = "serviceWorker" in navigator;

  function topWindow() {
    try { return window.top || window; } catch (e) { return window; }
  }

  function reloadTop() {
    var w = topWindow();
    try { w.location.reload(); } catch (e) { window.location.reload(); }
  }

  function appVersion() {
    return (window.PDFMasterAppInfo && window.PDFMasterAppInfo.APP_VERSION) || "Unknown";
  }

  function shortVersion(cacheName) {
    var m = /-(v[\w.\-]+)$/i.exec(cacheName || "");
    return m ? m[1] : (cacheName || "");
  }

  function formatTime(d) {
    try { return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); }
    catch (e) { return d.toLocaleString(); }
  }

  function setText(id, text) {
    var el = $(id);
    if (el) el.textContent = text;
  }

  function setStatus(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.className = "update-status" + (kind ? " is-" + kind : "");
  }

  /* ---------------- Service worker helpers ---------------- */

  function getRegistration() {
    if (!hasSW) return Promise.resolve(null);
    return navigator.serviceWorker.getRegistration("/").then(function (reg) {
      if (reg) return reg;
      // Standalone visit before index.htm ever registered the worker (rare): register it here.
      return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    }).catch(function () { return null; });
  }

  function queryWorkerVersion(worker) {
    return new Promise(function (resolve) {
      if (!worker || typeof MessageChannel === "undefined") { resolve(null); return; }
      var channel = new MessageChannel();
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, VERSION_QUERY_TIMEOUT_MS);
      channel.port1.onmessage = function (event) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(event.data && event.data.version ? event.data : null);
      };
      try {
        worker.postMessage({ type: "GET_VERSION" }, [channel.port2]);
      } catch (e) {
        done = true;
        clearTimeout(timer);
        resolve(null);
      }
    });
  }

  function cacheNameFromStorage() {
    if (!("caches" in window)) return Promise.resolve(null);
    return caches.keys().then(function (keys) {
      var mine = keys.filter(function (k) { return CACHE_PREFIX.test(k); });
      if (!mine.length) return null;
      // Prefer the highest vNN if several exist.
      mine.sort(function (a, b) {
        var na = parseInt((/v(\d+)/i.exec(a) || [0, 0])[1], 10);
        var nb = parseInt((/v(\d+)/i.exec(b) || [0, 0])[1], 10);
        return nb - na;
      });
      return mine[0];
    }).catch(function () { return null; });
  }

  var swInfo = { version: null, short: null, source: null };

  async function readSwVersion(reg) {
    swInfo = { version: null, short: null, source: null };
    var worker = (hasSW && navigator.serviceWorker.controller) || (reg && reg.active) || null;
    var reply = await queryWorkerVersion(worker);
    if (reply) {
      swInfo = { version: reply.version, short: reply.shortVersion || shortVersion(reply.version), source: "live" };
      return swInfo;
    }
    var cached = await cacheNameFromStorage();
    if (cached) swInfo = { version: cached, short: shortVersion(cached), source: "cache" };
    return swInfo;
  }

  function swVersionLabel() {
    if (!swInfo.version) return hasSW ? "Unknown" : "Not supported";
    var label = swInfo.version;
    if (swInfo.short && swInfo.short !== swInfo.version) label += " (" + swInfo.short + ")";
    return label;
  }

  function swStatus(reg) {
    if (!hasSW) return "Not supported by this browser";
    if (!reg) return "Not active";
    if (reg.waiting) return "Waiting update available";
    if (reg.installing) return "Installing";
    if (reg.active && reg.active.state === "activated") {
      return navigator.serviceWorker.controller ? "Active" : "Active (controls this page after reload)";
    }
    if (reg.active) return "Installing";
    return "Not active";
  }

  /* ---------------- Diagnostics ---------------- */

  // Same rule as scripts/mobile-pdf-viewer.js ShouldUseCanvasViewer().
  function usesCanvasViewer() {
    if (navigator.pdfViewerEnabled === false) return true;
    var ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;
    if (navigator.userAgentData && navigator.userAgentData.mobile === true) return true;
    return false;
  }

  function renderDiagnostics() {
    var pve = navigator.pdfViewerEnabled;
    var mode = usesCanvasViewer() ? "Mobile PDF.js Canvas" : "Native Browser Viewer";
    setText("infoViewerMode", mode + " (navigator.pdfViewerEnabled: " + (typeof pve === "boolean" ? String(pve) : "not reported") + ")");
    setText("infoConnection", navigator.onLine === false ? "Offline" : "Online");
  }

  async function refreshInfo() {
    setText("infoAppVersion", appVersion());
    setText("infoBuildDate", (window.PDFMasterAppInfo && window.PDFMasterAppInfo.BUILD_DATE) || "Unknown");
    renderDiagnostics();
    var reg = await getRegistration();
    await readSwVersion(reg);
    setText("infoSwVersion", swVersionLabel() + (swInfo.source === "cache" ? " (from cache)" : ""));
    setText("infoSwStatus", swStatus(reg));
    return reg;
  }

  /* ---------------- Check for Updates ---------------- */

  function waitForWorkerSettled(worker) {
    return new Promise(function (resolve) {
      if (!worker) { resolve(null); return; }
      var finished = function (s) { return s === "installed" || s === "activated" || s === "redundant"; };
      if (finished(worker.state)) { resolve(worker.state); return; }
      var timer = setTimeout(function () { worker.removeEventListener("statechange", onChange); resolve(worker.state); }, INSTALL_WAIT_TIMEOUT_MS);
      function onChange() {
        if (finished(worker.state)) {
          clearTimeout(timer);
          worker.removeEventListener("statechange", onChange);
          resolve(worker.state);
        }
      }
      worker.addEventListener("statechange", onChange);
    });
  }

  function activateWaitingWorker(reg, worker) {
    return new Promise(function (resolve) {
      var done = false;
      var finish = function () {
        if (done) return;
        done = true;
        navigator.serviceWorker.removeEventListener("controllerchange", finish);
        resolve();
      };
      navigator.serviceWorker.addEventListener("controllerchange", finish);
      try { worker.postMessage({ type: "SKIP_WAITING" }); } catch (e) {}
      // Fallback: if controllerchange never fires, reload anyway after a short wait.
      setTimeout(finish, CONTROLLER_CHANGE_TIMEOUT_MS);
    }).then(function () {
      setStatus("updateStatus", "Update installed. Reloading…", "ok");
      reloadTop();
    });
  }

  var checking = false;

  async function checkForUpdates() {
    if (checking) return;
    var btn = $("btnCheckForUpdates");
    checking = true;
    if (btn) btn.disabled = true;
    setStatus("updateStatus", "Checking for updates…", "busy");

    try {
      if (!hasSW) {
        setStatus("updateStatus", "This browser does not support offline app updates. Reload the page to get the latest version.", "warn");
        return;
      }
      if (navigator.onLine === false) {
        setStatus("updateStatus", "You appear to be offline. Connect to the internet and try again.", "warn");
        return;
      }

      var reg = await getRegistration();
      if (!reg) {
        setStatus("updateStatus", "The service worker is not registered. Use Force Refresh below to reload the latest version.", "warn");
        return;
      }

      var hadController = !!navigator.serviceWorker.controller;

      // A worker may already be waiting (e.g. the update banner was dismissed with "Later").
      if (!reg.waiting) {
        try {
          await reg.update();
        } catch (e) {
          setStatus("updateStatus", "Could not check for updates. Check your internet connection and try again.", "warn");
          return;
        }
      }

      if (reg.installing) {
        setStatus("updateStatus", "Downloading update…", "busy");
        await waitForWorkerSettled(reg.installing);
      }

      var waiting = reg.waiting;
      if (waiting && hadController) {
        setStatus("updateStatus", "Update found. Installing…", "busy");
        await activateWaitingWorker(reg, waiting);
        return;
      }

      // No update (or a first install with nothing to replace): report current versions.
      await refreshInfo();
      setStatus("updateStatus",
        "You're up to date. App Version " + appVersion() + ", Service Worker " + swVersionLabel() +
        ". Checked " + formatTime(new Date()) + ".", "ok");
    } catch (e) {
      setStatus("updateStatus", "Something went wrong while checking for updates. Please try again.", "warn");
    } finally {
      checking = false;
      if (btn) btn.disabled = false;
    }
  }

  /* ---------------- Force Refresh ---------------- */

  var forcing = false;

  async function forceRefresh() {
    if (forcing) return;
    forcing = true;
    var btn = $("btnForceRefresh");
    if (btn) btn.disabled = true;
    setStatus("forceRefreshStatus", "Clearing app cache…", "busy");
    try {
      if (hasSW) {
        var regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(function (r) { return r.unregister().catch(function () { return false; }); }));
      }
      if ("caches" in window) {
        var keys = await caches.keys();
        await Promise.all(keys.filter(function (k) { return CACHE_PREFIX.test(k); })
          .map(function (k) { return caches.delete(k).catch(function () { return false; }); }));
      }
    } catch (e) {
      // Reload regardless; the network will serve fresh files.
    }
    setStatus("forceRefreshStatus", "Reloading latest version… Your saved PDFs are kept.", "ok");
    // Reload the top window bypassing nothing special: with no SW and empty caches the browser fetches fresh files.
    setTimeout(reloadTop, 400);
  }

  /* ---------------- Init ---------------- */

  function start() {
    var checkBtn = $("btnCheckForUpdates");
    var forceBtn = $("btnForceRefresh");
    if (checkBtn) checkBtn.addEventListener("click", checkForUpdates);
    if (forceBtn) forceBtn.addEventListener("click", forceRefresh);

    refreshInfo();

    if (hasSW) {
      navigator.serviceWorker.addEventListener("controllerchange", function () { refreshInfo(); });
      navigator.serviceWorker.ready.then(function (reg) {
        refreshInfo();
        ["installing", "waiting", "active"].forEach(function (k) {
          if (reg[k]) reg[k].addEventListener("statechange", function () { refreshInfo(); });
        });
        reg.addEventListener("updatefound", function () {
          refreshInfo();
          if (reg.installing) reg.installing.addEventListener("statechange", function () { refreshInfo(); });
        });
      }).catch(function () {});
    }
    window.addEventListener("online", renderDiagnostics);
    window.addEventListener("offline", renderDiagnostics);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
