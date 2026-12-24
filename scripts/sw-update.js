/************************************************************************************************************
 *  PDF Master PWA — Service Worker registration + unobtrusive update banner.
 *  Same lifecycle as BoozeTracker (HAR-24/26/29):
 *    - a new sw.js installs and WAITS (no skipWaiting on install)
 *    - the page detects the waiting worker (reg.waiting, updatefound -> installed) and shows a small
 *      glossy banner: "Update now" / "Later"
 *    - "Update now" posts { type: "SKIP_WAITING" } to the waiting worker
 *    - controllerchange then reloads the page exactly once
 *    - update checks: on ready, visibilitychange (back to foreground), pageshow, focus, and every
 *      20 minutes while visible; network checks throttled to at most once per 60 s
 ************************************************************************************************************/
(function () {
  "use strict";

  if (!("serviceWorker" in navigator)) return;
  // Legacy *.azurewebsites.net redirect in progress (scripts/domain-redirect.js): do not re-register.
  if (window.__PDFMasterLegacyRedirect) return;

  var APP_NAME = "PDF Master";
  var SW_UPDATE_CHECK_MIN_INTERVAL_MS = 60 * 1000;
  var SW_FOREGROUND_UPDATE_INTERVAL_MS = 20 * 60 * 1000;

  var pendingSwWorker = null;
  var swBannerDismissed = false;
  var swRefreshing = false;
  var swRetryBound = false;
  var hadController = !!navigator.serviceWorker.controller;

  function isVisible(el) {
    if (!el) return false;
    var cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden";
  }

  // Don't pop the banner over an open dialog, the camera scanner, the mobile Files drawer, or while typing.
  function isSwBannerSuppressed() {
    if (document.querySelector(".backdrop.open, .modal.open, dialog[open]")) return true;
    if (isVisible(document.getElementById("cameraWrap"))) return true;
    if (document.body.classList.contains("drawer-open")) return true;
    var active = document.activeElement;
    if (active && (active.matches("input, textarea, select") || active.isContentEditable)) return true;
    return false;
  }

  // Sit just below the top bar + toolbar so no controls are covered.
  function positionBanner(banner) {
    var anchor = document.querySelector(".toolbar") || document.querySelector(".topbar");
    var bottom = anchor ? anchor.getBoundingClientRect().bottom : 0;
    if (bottom < 0) bottom = 0;
    banner.style.top = Math.round(bottom + 10) + "px";
  }

  function renderSwUpdateBanner() {
    if (!pendingSwWorker || swBannerDismissed || document.getElementById("swUpdateBanner")) return;
    if (isSwBannerSuppressed()) {
      if (!swRetryBound) {
        swRetryBound = true;
        var retry = function () { setTimeout(renderSwUpdateBanner, 0); };
        document.addEventListener("focusout", retry);
        document.addEventListener("click", retry);
        document.addEventListener("visibilitychange", retry);
      }
      return;
    }

    var banner = document.createElement("aside");
    banner.id = "swUpdateBanner";
    banner.className = "sw-update-banner";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");

    var text = document.createElement("p");
    text.className = "sw-update-text";
    text.textContent = "A new version of " + APP_NAME + " is ready.";

    var actions = document.createElement("div");
    actions.className = "sw-update-actions";

    var updateBtn = document.createElement("button");
    updateBtn.type = "button";
    updateBtn.className = "sw-update-btn";
    updateBtn.textContent = "Update now";
    updateBtn.addEventListener("click", function () {
      updateBtn.disabled = true;
      updateBtn.textContent = "Updating\u2026";
      if (pendingSwWorker) {
        pendingSwWorker.postMessage({ type: "SKIP_WAITING" });
      }
    });

    var laterBtn = document.createElement("button");
    laterBtn.type = "button";
    laterBtn.className = "sw-update-later";
    laterBtn.textContent = "Later";
    laterBtn.addEventListener("click", function () {
      swBannerDismissed = true;
      banner.remove();
    });

    actions.appendChild(updateBtn);
    actions.appendChild(laterBtn);
    banner.appendChild(text);
    banner.appendChild(actions);
    document.body.appendChild(banner);
    positionBanner(banner);

    window.addEventListener("resize", function () {
      var b = document.getElementById("swUpdateBanner");
      if (b) positionBanner(b);
    });
  }

  function notifySwWaiting(worker) {
    // Only an update (page already controlled by an older worker) shows the banner; first install is silent.
    if (!worker || !navigator.serviceWorker.controller) return;
    pendingSwWorker = worker;
    renderSwUpdateBanner();
  }

  navigator.serviceWorker.addEventListener("controllerchange", function () {
    // The very first controller claiming a fresh page is not an update: don't reload.
    if (!hadController) { hadController = true; return; }
    if (swRefreshing) return;
    swRefreshing = true;
    window.location.reload();
  });

  function start() {
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(function (reg) {
      if (reg.waiting && navigator.serviceWorker.controller) {
        notifySwWaiting(reg.waiting);
      }

      var watchedWorkers = [];
      function watchInstallingWorker(installing) {
        if (!installing || watchedWorkers.indexOf(installing) !== -1) return;
        watchedWorkers.push(installing);
        installing.addEventListener("statechange", function () {
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            notifySwWaiting(reg.waiting || installing);
          }
        });
      }

      if (reg.installing) watchInstallingWorker(reg.installing);
      reg.addEventListener("updatefound", function () {
        watchInstallingWorker(reg.installing);
      });

      var lastSwUpdateCheckAt = 0;
      var swUpdateCheckInFlight = null;

      function checkForSwUpdate() {
        if (reg.waiting && navigator.serviceWorker.controller) {
          notifySwWaiting(reg.waiting);
        }
        if (swUpdateCheckInFlight) return swUpdateCheckInFlight;
        var now = Date.now();
        if (lastSwUpdateCheckAt && now - lastSwUpdateCheckAt < SW_UPDATE_CHECK_MIN_INTERVAL_MS) {
          return Promise.resolve();
        }
        lastSwUpdateCheckAt = now;
        swUpdateCheckInFlight = reg.update().then(function () {
          if (reg.installing) watchInstallingWorker(reg.installing);
          if (reg.waiting && navigator.serviceWorker.controller) {
            notifySwWaiting(reg.waiting);
          }
        }).catch(function () {
          // Offline or transient network error: try again on the next foreground/periodic check.
        }).then(function () {
          swUpdateCheckInFlight = null;
        });
        return swUpdateCheckInFlight;
      }

      var swForegroundTimer = null;
      function startSwForegroundTimer() {
        if (swForegroundTimer !== null || document.visibilityState !== "visible") return;
        swForegroundTimer = setInterval(function () {
          if (document.visibilityState === "visible") checkForSwUpdate();
        }, SW_FOREGROUND_UPDATE_INTERVAL_MS);
      }
      function stopSwForegroundTimer() {
        if (swForegroundTimer === null) return;
        clearInterval(swForegroundTimer);
        swForegroundTimer = null;
      }

      navigator.serviceWorker.ready.then(function () { checkForSwUpdate(); }).catch(function () {});

      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") {
          checkForSwUpdate();
          if (reg.waiting && navigator.serviceWorker.controller) notifySwWaiting(reg.waiting);
          startSwForegroundTimer();
        } else {
          stopSwForegroundTimer();
        }
      });
      window.addEventListener("pageshow", function () {
        checkForSwUpdate();
        if (reg.waiting && navigator.serviceWorker.controller) notifySwWaiting(reg.waiting);
        startSwForegroundTimer();
      });
      window.addEventListener("focus", function () {
        if (reg.waiting && navigator.serviceWorker.controller) notifySwWaiting(reg.waiting);
        checkForSwUpdate();
      });
      startSwForegroundTimer();
    }).catch(function (error) {
      console.log("Service Worker Registration Failed: " + error);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
