/************************************************************************************************************
 *  PDF Master PWA — App Version (single source of truth).
 *  Bump APP_VERSION / BUILD_DATE with each release. The App Info page (app-info.htm) reads this.
 *  The Service Worker version is NOT stored here: it is queried live from the running service worker.
 ************************************************************************************************************/
(function () {
  "use strict";
  window.PDFMasterAppInfo = Object.freeze({
    APP_VERSION: "1.0.2026.12.20",
    BUILD_DATE: "December 20, 2026"
  });
})();
