/**********************************
 * 
 *  pwa-installer.js
 *  prompts users to install the PWA
 *  Created by: Marcus Schuff dba Schuff Software Company
 * 
 * 
 **********************************/


const AppStatus = {
    PromptObj: null,
    get AppInstalled() {

        let installed = false; 
        let storeValue = window.localStorage.getItem("AppInstalled"); 

        if (storeValue === "true") {
            installed = true; 
        }

        return installed; 
    }, 
    set AppInstalled(v) { window.localStorage.setItem("AppInstalled", v); }, 
    get InstallPrompted() {

        let prompted = false;

        let storeValue = window.localStorage.getItem("InstallPrompted");

        if (storeValue === "true") {
            prompted = true; 
        }
        
        return prompted;
    },
    set InstallPrompted(v) { window.localStorage.setItem("InstallPrompted", v); }, 
    get IsChromeBrowser() { return !!window.chrome; }
}; 


(async function () {


    window.addEventListener("beforeinstallprompt", async (e) => {

        try {

            console.log("beforeinstallprompt fired");

            e.preventDefault();

            AppStatus.PromptObj = e;

            const relatedApps = await navigator.getInstalledRelatedApps();

            if (relatedApps.length === 0) {
                
                if (!AppStatus.PromptObj) return;

                if (AppStatus.AppInstalled) throw new Error("App is already installed.");

                if (AppStatus.InstallPrompted) throw new Error("Install has already been prompted.");  


                let prompt = document.createElement("div");
                prompt.id = "installPrompt";
                prompt.innerHTML = "<h1> Would you like to install PDF Master?</h1>";

                let btn = document.createElement("button");
                btn.id = "install-btn";
                btn.classList.add("installBtns");
                btn.innerHTML = "Install PDF Master";
                btn.addEventListener("click", async (evt) => {
                    document.body.removeChild(prompt);
                    PageUI.RequestInstall(evt);
                    AppStatus.InstallPrompted = true;
                });

                let cncl = document.createElement("button");
                cncl.id = "cancel-btn";
                cncl.classList.add("installBtns");
                cncl.innerHTML = "No Thanks";
                cncl.addEventListener("click", () => {
                    document.body.removeChild(prompt);
                    AppStatus.InstallPrompted = true;
                });

                prompt.appendChild(btn);
                prompt.appendChild(cncl);
                document.body.appendChild(prompt);

                prompt.style.left = (window.innerWidth - prompt.offsetWidth) / 2 + "px";

            }
            else {

                AppStatus.AppInstalled = true;

                relatedApps.forEach(async (app) => {

                    console.log("PDF Master PWA is installed as a related app on this device.");
                    console.log(app.id, app.platform, app.url); // logs the related app's platform
                });
            }
        }
        catch (error) {
            console.log(error);             
        }

    });

})();


window.addEventListener("DOMContentLoaded", () => {

    if (window.matchMedia("(display-mode: standalone)").matches) {
        AppStatus.AppInstalled = true; 
    } 


    if (AppStatus.AppInstalled) {
        console.log("PDF Master PWA is installed on this device.");
        PageUI.BtnInstallApp.style.display = "none";
    }
    else {
        PageUI.BtnInstallApp.style.display = "block"; 
    }

});            