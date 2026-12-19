/**********************************
 *  pwa-installer.js — Non-intrusive PWA Install Handler
 **********************************/

const AppStatus = {
    PromptObj: null,
    IsStandalone() {
        return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    },
    get AppInstalled() {
        return this.IsStandalone() || window.localStorage.getItem("AppInstalled") === "true";
    },
    set AppInstalled(v) {
        try { window.localStorage.setItem("AppInstalled", String(Boolean(v))); } catch (e) {}
    }
};

function syncInstallVisibility() {
    const installed = AppStatus.IsStandalone();
    document.body.classList.toggle("is-standalone", installed);
}

window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    AppStatus.PromptObj = e;
    syncInstallVisibility();
});

window.addEventListener("appinstalled", () => {
    AppStatus.PromptObj = null;
    AppStatus.AppInstalled = true;
    document.body.classList.add("is-standalone");
    NotifyToast("success", "PDF Master installed", "You can now launch it like a native app.");
});

window.addEventListener("DOMContentLoaded", syncInstallVisibility);
