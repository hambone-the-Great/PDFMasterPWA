const CACHE_NAME = "pdf-master-cache-v25";

// Legacy *.azurewebsites.net deprecation: on the old host this worker is a one-time "breakout"
// worker for installed PWAs still running v24. It skips precaching (every precache URL would be
// 301-redirected to pdf-master.org and fail), activates immediately, clears the old caches,
// unregisters itself, and moves open windows to https://pdf-master.org. On pdf-master.org and
// localhost these flags are inert and the normal lifecycle below is unchanged.
const IS_LEGACY_AZURE_HOST = self.location.hostname.toLowerCase().endsWith(".azurewebsites.net");
const LEGACY_REDIRECT_MODE = "redirect"; // "redirect" | "banner" (keep in sync with scripts/domain-redirect.js)
// The breakout only runs in "redirect" mode; in "banner" mode the old host keeps working normally.
const LEGACY_BREAKOUT = IS_LEGACY_AZURE_HOST && LEGACY_REDIRECT_MODE === "redirect";
const CANONICAL_ORIGIN = "https://pdf-master.org";

function BuildLegacyBreakoutUrl(clientUrl) {
    try {
        const url = new URL(clientUrl);
        let path = url.pathname || "/";
        if (path.charAt(0) !== "/") path = "/" + path;
        return CANONICAL_ORIGIN + path + url.search;
    } catch (e) {
        return CANONICAL_ORIGIN + "/";
    }
}

console.log("Service worker started.");

// Use the install event to pre-cache all initial resources.
self.addEventListener('install', event => {

    console.log("Service worker installing."); 

    if (LEGACY_BREAKOUT) {
        // Do not precache on the old host, and do not wait for "Update now": activate right away.
        event.waitUntil(self.skipWaiting());
        return;
    }

    event.waitUntil((async () => {

        const cache = await caches.open(CACHE_NAME);

        // Always bypass the browser HTTP cache during SW install so an update never copies
        // stale HTML/JS/CSS out of heuristic HTTP cache into the new service worker cache.
        const PRECACHE_URLS = [
            "/",                  
            "/about.htm",            
            "/app-info.htm",
            "/contact.htm",            
            "/dependencies.htm",
            "/index.htm",            
            "/license.htm",            
            "/manifest.json",
            "/privacy.htm",
            "/terms.htm",            
            "/user-instructions.htm",
            "/favicon.ico",       
            "/scripts/PdfCommon.js",
            "/scripts/PdfMaster.js",
            "/scripts/pdf-lib-helper.js",            
            "/scripts/pdf-lib.min.js",
            "/scripts/pwa-installer.js",
            "/scripts/confirm-modal.js",
            "/scripts/main.js", 
            "/scripts/menu.js",
            "/scripts/animations.js",
            "/scripts/camera.js", 
            "/scripts/camera_class.js", 
            "/scripts/imageHelper.js",
            "/scripts/startup.js",
            "/scripts/sw-update.js",
            "/scripts/app-version.js",
            "/scripts/app-info.js",
            "/scripts/easter-egg.js",
            "/scripts/mobile-pdf-viewer.js",
            "/scripts/find-in-page.js",
            "/scripts/domain-redirect.js",
            "/scripts/markup.js",
            "/scripts/compress.js",
            "/scripts/pdf-to-images.js",
            "/styles/markup.css",
            "/styles/main.css", 
            "/styles/mobile.css", 
            "/styles/content.css", 
            "/styles/reset.css",                                    
            "/images/pdf-256.ico",
            "/images/pdf-256.png",
            "/images/pdf-icon-480.png",
            "/images/pdf-icon.png",
            "/images/icon-192.png",
            "/images/icon-512.png",
            "/images/icon-maskable-512.png",
            "/images/apple-touch-icon.png",
            "/images/screenshot-desktop.png",
            "/images/screenshot-desktop-light.png",
            "/images/screenshot-mobile.png",
            "/images/screenshot-mobile-light.png",
            "/images/pdf-master-mark.svg",
            "/images/og-share-card.png",
            "/images/pdf-merge-icon.ico",
            "/images/pdf-protect-icon.ico",
            "/images/pdf-protect-logo.png",
            "/images/pdf-rotate-icon.ico",
            "/images/pdf-split-icon.ico",
            "/images/pdf-split-logo.png",
            "/images/loading.gif", 
            "/images/refresh.png",
            "/images/folder.png",            
            "/images/flash.png",
            "/images/arrow-lt.png",
            "/images/arrow-rt.png",
            "/images/refresh-dark.png",            
            "/images/zip-sm.png", 
            "/images/zip.png",
            "/images/drop.svg",
            "/images/ssc.svg",
            "/images/flash.svg",
            "/images/refresh.svg",
            "/images/share.svg",
            "/images/rtfm.svg",
            "/styles/errors.css",
            "/scripts/error-helper.js",
            "/vendor/pdf-encrypt.umd.js",
            "/vendor/fflate.umd.js",
            "/vendor/pdf-encrypt.LICENSE.txt",
            "/vendor/fflate.LICENSE.txt"
        ];
        await cache.addAll(PRECACHE_URLS.map(url => new Request(url, { cache: "reload" })));

        // Unobtrusive updates (same lifecycle as BoozeTracker): do NOT call skipWaiting() on install.
        // A new version installs and then waits until the user taps "Update now" in the update banner,
        // which posts { type: "SKIP_WAITING" } (handled below). Active sessions are never interrupted.

    })());

});


self.addEventListener("activate", event => {

    console.log("Service worker activated.");

    if (LEGACY_BREAKOUT) {
        event.waitUntil((async () => {
            try {
                const keys = await caches.keys();
                await Promise.all(keys.map(key => caches.delete(key).catch(() => false)));
            } catch (e) {}

            try { await self.clients.claim(); } catch (e) {}

            let windows = [];
            try {
                windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
            } catch (e) {}

            // Unregister before navigating so the follow-up navigation goes to the network (IIS 301).
            try { await self.registration.unregister(); } catch (e) {}

            await Promise.all(windows.map(async client => {
                // Cross-origin client.navigate() is rejected by the Service Worker spec; try it anyway,
                // then fall back to reloading the same (old-host) URL, which the server 301s to pdf-master.org.
                try {
                    const navigated = await client.navigate(BuildLegacyBreakoutUrl(client.url));
                    if (navigated) return;
                } catch (e) {}
                try { await client.navigate(client.url); } catch (e) {}
            }));
        })());
        return;
    }

    // Delete caches from older versions (e.g. "PDF-Master-Cache-v1" / "PDF-Master-Cache-v2").
    event.waitUntil((async () => {

        const keys = await caches.keys();

        await Promise.all(
            keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
        );

        await self.clients.claim();

    })());

}); 


self.addEventListener('fetch', event => {

    //console.log("fetching from sw.js"); 

    //console.log(event); 

    // Old host: never serve stale cached responses; go to the network, which returns the IIS 301.
    if (LEGACY_BREAKOUT) return;

    event.respondWith((async () => {

        const cache = await caches.open(CACHE_NAME);

        // Get the resource from the cache.
        const cachedResponse = await cache.match(event.request);

        //console.log("checking cache...");

        if (cachedResponse) {
            //console.log("item found in cache. returning.");
            return cachedResponse;
        }
        else
        {

            //console.log("item not found in cache. getting resource online.");
            try
            {
                
                // If the resource was not in the cache, try the network.
                const fetchResponse = await fetch(event.request);

                // Runtime cache (never precached): keep lazily loaded, self-hosted PDF.js files for
                // offline mobile previews once a device has actually requested them.
                try {
                    const url = new URL(event.request.url);
                    if (event.request.method === "GET" && url.origin === self.location.origin &&
                        url.pathname.startsWith("/vendor/pdfjs/") && fetchResponse && fetchResponse.ok && fetchResponse.status === 200) {
                        await cache.put(event.request, fetchResponse.clone());
                    }
                } catch (e) {}

                return fetchResponse;
            }
            catch (e)
            {
                // The network failed.
                console.log("Service Worker Error: " + e); 
            }
        }
    })());
});


self.addEventListener("message", event => {

    // App Info page: report this worker's cache version (live Service Worker Version readout).
    if (event.data && event.data.type === "GET_VERSION") {
        if (event.ports && event.ports[0]) {
            const m = /-(v[\w.\-]+)$/i.exec(CACHE_NAME);
            event.ports[0].postMessage({ version: CACHE_NAME, shortVersion: m ? m[1] : CACHE_NAME });
        }
        return;
    }

    // Update banner: activate the waiting worker only when the user chooses to update.
    if (event.data && event.data.type === "SKIP_WAITING") {
        self.skipWaiting();
        return;
    }

    console.log(event.type + ": " + event.data);     

}); 