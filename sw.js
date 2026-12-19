const CACHE_NAME = "pdf-master-cache-v5";

console.log("Service worker started.");

// Use the install event to pre-cache all initial resources.
self.addEventListener('install', event => {

    console.log("Service worker installing."); 

    event.waitUntil((async () => {

        const cache = await caches.open(CACHE_NAME);

        await cache.addAll([
            "/",                  
            "/about.htm",            
            "/contact.htm",            
            "/dependencies.htm",
            "/index.htm",            
            "/license.htm",            
            "/manifest.json",
            "/orientation.htm",
            "/privacy.htm",
            "/terms.htm",            
            "/user-instructions.htm",
            "/favicon.ico",       
            "/scripts/PdfCommon.js",
            "/scripts/PdfMaster.js",
            "/scripts/pdf-lib-helper.js",            
            "/scripts/pdf-lib.min.js",
            "/scripts/pwa-installer.js",
            "/scripts/main.js", 
            "/scripts/menu.js",
            "/scripts/animations.js",
            "/scripts/camera.js", 
            "/scripts/camera_class.js", 
            "/scripts/imageHelper.js",
            "/scripts/startup.js",
            "/styles/main.css", 
            "/styles/mobile.css", 
            "/styles/content.css", 
            "/styles/reset.css",                                    
            "/images/pdf-256.ico",
            "/images/pdf-256.png",
            "/images/pdf-icon-480.png",
            "/images/pdf-icon.png",
            "/images/pdf-master.png",
            "/images/pdf-master-512.png",
            "/images/pdf-master-mark.svg",
            "/images/og-share-card.png",
            "/images/pdf-merge-icon.ico",
            "/images/pdf-protect-icon.ico",
            "/images/pdf-protect-logo.png",
            "/images/pdf-rotate-icon.ico",
            "/images/pdf-split-icon.ico",
            "/images/pdf-split-logo.png",
            "/images/pdf-master-android-screenshot.png",
            "/images/pdf-master-iphone-screenshot.png",
            "/images/pdf-master-laptop-screenshot.png",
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
        ]);

        await self.skipWaiting();

    })());

});


self.addEventListener("activate", event => {

    console.log("Service worker activated.");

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

    console.log(event.type + ": " + event.data);     

}); 