/***********************************************
 *  PDF Master PWA
 *  main.js
 *  Marcus Schuff dba Schuff Software Company
 * 
 ***********************************************/

/* Begin main.js */

/* PdfMaster.js makes the magic happen. */
const PDFMaster = new PdfMaster(); 

//I'm questioning the wisdom putting this all in one big object.
const PageUI = {
    iFrameLoaded: false,
    TouchTimer: null,  
    _viewerSource: null,
    get PdfWrap() { return document.querySelector("#pdfWrap"); },
    /* PdfViewer is the object associated with the <object> element on index.htm */
    get PdfViewer() { return document.querySelector("#pdfViewer"); },
    get PdfViewerSource() { return PageUI._viewerSource; },
    set PdfViewerSource(pdf) { PageUI.SetViewerSource(pdf); },
    get ReorderActive() { return document.querySelector("#ReorderActive").value; },
    set ReorderActive(v) { document.querySelector("#ReorderActive").value = v; },
    get UploadWrap() { return document.querySelector("#uploadWrap"); },
    get NavBar() { return document.querySelector("nav"); },
    get ActiveFileName() { return document.querySelector("#ActiveFileName").value; },
    set ActiveFileName(v) { document.querySelector("#ActiveFileName").value = v; },
    get PageCount() { return document.querySelector("#PageCount").value; },
    set PageCount(v) { document.querySelector("#PageCount").value = v; },
    get RotationDegrees() { return document.querySelector("#RotationDeg").value; },
    set RotationDegrees(v) { document.querySelector("#RotationDeg").value = v; },
    get LoadingPanel() { return document.querySelector("#loading"); },
    get LogoWrap() { return document.querySelector("#logoWrap"); },    
    get FileUrl() { return document.querySelector("#FileUrl").value; },
    set FileUrl(v) { document.querySelector("#FileUrl").value = v; },    
    get UploadControl() { return document.querySelector("#fileUploader"); },    
    get Password1() { return document.querySelector("#txtPassword").value; },
    set Password1(v) { document.querySelector("#txtPassword").value = v; },
    get Password2() { return document.querySelector("#txtPassword2").value; },
    set Password2(v) { document.querySelector("#txtPassword2").value = v; },
    get ButtonsWrap() { return document.querySelector("#btnWrap"); },
    get SidePanel() { return document.querySelector("#sidepnl"); },
    get ProtectedPdfPanel() { return document.querySelector("#protectedPdf"); },
    get TxtSplitPages() { return document.querySelector("#txtSplitPages").value; },
    set TxtSplitPages(v) { document.querySelector("#txtSplitPages").value = v; },
    get IframeWrap() { return document.querySelector("#iframeWrap"); },
    get IframeMain() { return document.querySelector("#iframe_main"); },
    get IframeSrc() { return PageUI.IframeMain.src; },
    set IframeSrc(v) { PageUI.IframeMain.src = v; },
    get LblPageCount() { return document.querySelector("#lblPageCount").innerHTML; },
    set LblPageCount(v) { document.querySelector("#lblPageCount").innerHTML = v; },
    get SplitPdfFileBrowser() { return document.querySelector("#splitPdfFileBrowser"); },
    get FileExplorer() { return document.querySelector("#fileExplorer"); },
    get FileExplorerContainer() { return document.querySelector("#fileExplorerWrap"); },
    get SessionId() { return document.querySelector("#SessionId").value; },
    set SessionId(v) { document.querySelector("#SessionId").value = v; },
    get ActiveUUID() { return document.querySelector("#ActiveUUID").value; },
    set ActiveUUID(v) { document.querySelector("#ActiveUUID").value = v; },
    get PdfExistsInDB() { return document.querySelector("#ActivePdfExistsInDB").value; },
    set PdfExistsInDB(v) { document.querySelector("#ActivePdfExistsInDB").value = v; },
    get MyFilesContainer() { return document.querySelector("#myFiles"); },
    get MyFiles() { return PageUI.MyFilesContainer.querySelectorAll(".docWrap"); },
    get ActiveFiles() { return document.querySelector("#myFiles").querySelectorAll(".active"); },
        
    //****<!-- Begin Buttons! -->****//    
    get BtnDelete() { return document.querySelector("#btnDelete"); },
    get BtnRename() { return document.querySelector("#btnRename"); },
    get BtnRotate() { return document.querySelector("#btnRotate"); },
    get BtnRefresh() { return document.querySelector("#btnRefresh"); },
    get BtnSelectAll() { return document.querySelector("#btnSelectAll"); },
    get BtnSplit() { return document.querySelector("#btnSplit"); },
    get BtnSplit2() { return document.querySelector("#btnSplitPdf"); },
    get BtnCancelSplit() { return document.querySelector("#btnCancelSplit"); },
    get BtnMerge() { return document.querySelector("#btnMerge"); },
    get BtnProtect() { return document.querySelector("#btnProtect"); },
    get BtnCancelProtect() { return document.querySelector("#btnCancelProtect"); },
    get BtnShowProtect() { return document.querySelector("#btnShowProtect"); },
    get BtnSave() { return document.querySelector("#btnSave"); },
    get BtnSaveAll() { return document.querySelector("#btnSaveAll"); },
    get BtnPrint() { return document.querySelector("#btnPrint"); },
    get BtnOddPages() { return document.querySelector("#btnOdd"); },
    get BtnEvenPages() { return document.querySelector("#btnEven"); },
    get BtnBurstPages() { return document.querySelector("#btnBurst"); },
    get BtnUpload() { return document.querySelector("#btnUpload"); },
    get BtnFlasher() { return document.querySelector("#btnFlasher"); },
    get BtnPnlFlasher() { return document.querySelector("#btnPnlFlasher"); },
    get BtnShowExplorer() { return document.querySelector("#btnShowExplorer"); },
    get BtnOpenCamera() { return document.querySelector("#btnOpenCamera"); },
    get BtnCancelScan() { return document.querySelector("#btnCancelScan"); },
    get BtnReorder() { return document.querySelector("#btnReorder"); },
    get BtnViewErrors() { return document.querySelector("#btnViewErrors"); },
    get BtnInstallApp() { return document.querySelector("#btnInstallApp"); },
    /****<!-- End Buttons! -->****/

    /****<!-- Begin Feature Detection! -->****/
    get ScreenWidth() { return window.screen.availWidth; },
    get ScreenHeight() { return window.screen.availHeight; },
    get PixelRatioWidth() { return window.screen.width * window.devicePixelRatio; },
    get PixelRatioHeight() { return window.screen.height * window.devicePixelRatio; },
    get SupportsCanvas() { return !!document.createElement("canvas").getContext;},

    get SupportsGeoLocation() {
        if ("geolocation" in navigator) return true; 
        return false; 
    }, 

    get IsLandscaped() { return PageUI.ScreenWidth > PageUI.ScreenHeight ? true : false; },    
    /****<!-- End Feature Detection! -->****/

    /****<!-- Begin PageUI Methods! -->****/

    SetViewerSource: async (pdf) => {

        try {

            if (!pdf) throw new Error("PdfViewerSource cannot be null.")            

            if (pdf.BlobUrl) {
                URL.revokeObjectURL(pdf.BlobUrl); //revoke the old blob url.
                pdf.BlobUrl = ""; 
            }

            if (!pdf.Base64Url) {
                pdf.Base64Url = await PDF.GetBase64Url(pdf); 
            }

            pdf.BlobUrl = Base64ToObjectUrl(pdf.Base64Url); //create a new blob url. 

            await PageUI.UpdatePageCount(pdf.Base64Url);

            // Always display from the local blob URL (no server copies any more).
            PageUI.FileUrl = pdf.BlobUrl;

            PageUI._viewerSource = pdf;            

            if (navigator.pdfViewerEnabled) {
                let viewer = document.createElement("object");
                viewer.setAttribute("type", "application/pdf");
                viewer.setAttribute("data", PageUI.FileUrl + "#toolbar=0");
                viewer.onload = (evt) => {
                    //console.log(evt); 
                    console.log("pdf viewer loaded");
                };
                PageUI.PdfViewer.appendChild(viewer);
            }
            else {
                // No built-in PDF viewer (e.g. some mobile browsers): show the local blob in an iframe.
                // Nothing is uploaded anywhere.
                console.log("browser doesn't support native pdf viewing; using local iframe viewer.");

                let iframe = document.createElement("iframe");

                iframe.id = "pdfVieweriFrame";
                iframe.type = "application/pdf";
                iframe.src = pdf.BlobUrl + "#toolbar=0";

                iframe.style.width = "100%";
                iframe.style.height = "100%";
                iframe.style.display = "block";

                PageUI.PdfViewer.appendChild(iframe);

                iframe.addEventListener("error", (e) => {
                    alert("iframe error");
                });

                PDFMaster.UpdatePdfInDB(pdf); //save changes to pdf - mainly the new blob url.
                
            }
        }
        catch (error) {
            //alert(e); 
            PageUI.HideLoadingPanel(); 
            PDFMaster.LogError(error);
            console.log(error); 
        }

    }, 

    PageUI_Load: () => {        
       
        if (!PDFMaster.Database) {

            console.log("Can't find DB"); 

            alert("The database was not found. Refreshing App."); 

            window.location.reload();
        }

        try {
            
            let response = PDFMaster.PdfTable.getAll();                         
            response.onsuccess = PageUI.LoadIndexDbPdfs; 
            response.onerror = () => { throw Error("WTF happened Scotty?"); }
            /*console.log(response);    */        
        }
        catch (error) {
            PageUI.HideLoadingPanel(); 
            PDFMaster.LogError(error);
            console.log(error); 
        }
    },

    LoadIndexDbPdfs: async (e) => {

        if (!e) { throw Error("No event object passed to LoadIndexDbPdfs()"); return; }

        let carrier = new PdfCarrier();
        carrier.SessionId = PageUI.SessionId; 

        carrier.PdfList = [...e.target.result];

        PageUI.CheckPdfCarrier_ThenLoad(carrier);

    }, 

    CheckPdfCarrier_ThenLoad: async (carrier) => {

        try {

            if (!carrier) return;

            if (carrier.PdfList.length === 0) return;

            if (carrier.HasError) { alert(carrier.ErrorMsg); throw new Error(carrier.ErrorMsg); }

            if (!carrier.Result) carrier.Result = carrier.PdfList.length > 0 ? "success" : "failed";

            if (carrier.Result === "success") {

                PageUI.PdfViewer.style.display = "block";

                PageUI.LogoWrap.style.display = "none";

                PageUI.IframeWrap.style.display = "none";

                PageUI.Load_PdfCarrier(carrier);
            }
        }
        catch (error) {
            PDFMaster.LogError(error); 
            console.log(error); 
        }


        PageUI.HideLoadingPanel();
    },

    RefreshPDF: () => {
        PageUI.RemovePdfViewerSource();
        PageUI.PdfViewerSource = PageUI.PdfViewerSource;
    },

    UpdatePageCount: async (v) => {

        //Get Page Count using PdfLibHelper
        const helper = new PdfLibHelper();
        PageUI.PageCount = await PDFMaster.GetPageCount(v);
        if (PageUI.PageCount > 0) {
            console.log("Page count: " + PageUI.PageCount);
            document.querySelector("#lblPageCount").innerHTML = PageUI.PageCount;            
        }
        else {
            document.querySelector("#lblPageCount").innerHTML = "";             
        }

        return PageUI.PageCount; 
    },

    RemovePdfViewerSource: () => {
        PageUI.PdfViewer.removeAttribute("data");
        while (PageUI.PdfViewer.lastChild) {
            PageUI.PdfViewer.removeChild(PageUI.PdfViewer.firstChild);
        }
    },

    FileSelect_Change: async (files) => {

        try {                        

            if (files.length <= 0) { alert("No files"); return; }
            
            let carrier = new PdfCarrier(); 

            PageUI.LoadingPanel.style.display = "block";

            for (let i = 0; i < files.length; i++) {
                let pdf = new PDF(); 
                let file = files[i]; 
                pdf.OrderIndex = pdf.OrderIndex <= 0 ? i : 0; 
                pdf = await PageUI.SaveLocal(file);
                carrier.PdfList.push(pdf);             
            }            

            PageUI.CheckPdfCarrier_ThenLoad(carrier);                                 
        }
        catch (error) {
            PageUI.HideLoadingPanel(); 
            PDFMaster.LogError(error);
            console.log(error); 
            //alert(error); 
        }     

        files = null; 
    },

    SaveLocal: async (file) => {        

        let pdf = new PDF();
        pdf.UUID = crypto.randomUUID(); 
        pdf.Name = file.name; 
        pdf.Base64Url = await ReadFile(file); 
        pdf.BlobUrl = Base64ToObjectUrl(pdf.Base64Url);
        pdf.SessionId = PageUI.SessionId; 
        pdf.PageCount = await PDFMaster.GetPageCount(pdf.BlobUrl);


        PDFMaster.SaveToDB(pdf);                 

        return pdf; 
 
    },

    BtnRotate_Click: async () => {

        if (!PageUI.PdfViewerSource) { alert("No file selected."); return; }

        PageUI.ShowLoadingPanel(); 

        PageUI.RotationDegrees = (PageUI.RotationDegrees + 90) % 360;

        let carrier = new PdfCarrier();
        carrier.SessionId = PageUI.SessionId; 

        for (let i = 0; i < PageUI.ActiveFiles.length; i++) {

            let file = PageUI.ActiveFiles[i]; 

            let pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid); 

            carrier.PdfList.push(pdf);             
        }


        let pdfCarrier = await PDFMaster.RotateLocal(carrier); 

        PageUI.CheckPdfCarrier_ThenLoad(pdfCarrier);

    },

    ShowSplitForm: () => {

        if (!PageUI.PdfViewerSource) { alert("No file selected."); return; }

        let form = document.querySelector("#pnlSplit");
        form.style.display = "block";

        PageUI.TxtSplitPages = "";

        PageUI.LblPageCount = PageUI.PageCount;

        document.querySelector("#txtSplitPages").focus();
    },

    HideSplitForm: () => {
        let form = document.querySelector("#pnlSplit");
        form.style.display = "none";
        //PageUI.TxtSplitPages = "";
    },

    BtnSplitPdf_Click: async () => {
        
        if (!PageUI.PdfViewerSource) { alert("No file selected."); return; }

        PageUI.ShowLoadingPanel(); 

        PageUI.HideSplitForm();

        let carrier = new PdfCarrier(); 
        carrier.SessionId = PageUI.SessionId; 

        let pdf = await PDFMaster.GetPdfFromUUID(PageUI.ActiveUUID);
        
        carrier.PdfList.push(pdf); 

        const pdfCarrier = await PDFMaster.SplitLocal(carrier, PageUI.TxtSplitPages);
        
        PageUI.CheckPdfCarrier_ThenLoad(pdfCarrier);
        
        PageUI.HideLoadingPanel(); 
        
    },

    ShowProtectorForm: () => {

        if (!PageUI.PdfViewerSource) { alert("No file selected."); return; }

        // Lazy-load the AES-256 encryption library while the user types the password.
        PdfMaster.LoadEncryptLibrary().catch((error) => { PDFMaster.LogError(error); console.log(error); });

        let form = document.querySelector("#pnlProtector");
        form.style.display = "block";

        document.querySelector("#txtPassword").focus();
    },

    HideProtectorForm: () => {
        let form = document.querySelector("#pnlProtector");
        form.style.display = "none";
        PageUI.Password1 = "";
        PageUI.Password2 = "";
    },

    BtnProtect_Click: async () => {

        if (PageUI.Password1 !== PageUI.Password2) {
            alert("Passwords don't match. Try again.");
            PageUI.Password1 = "";
            PageUI.Password2 = "";
            return;
        }
        else {

            PageUI.ShowLoadingPanel(); 
            

            let carrier = new PdfCarrier(); 
            carrier.SessionId = PageUI.SessionId; 

            for (let i = 0; i < PageUI.ActiveFiles.length; i++) {

                let file = PageUI.ActiveFiles[i]; 

                let pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid); 

                carrier.PdfList.push(pdf);

            }


            // 100% in the browser: AES-256 via the vendored @pdfsmaller/pdf-encrypt library.
            let rspCarrier = await PDFMaster.ProtectLocal(carrier, PageUI.Password1);

            if (!rspCarrier || rspCarrier.HasError) {
                PageUI.HideLoadingPanel();
                alert(rspCarrier && rspCarrier.ErrorMsg ? rspCarrier.ErrorMsg : "There was an error protecting your PDF.");
                return;
            }
            
            PageUI.CheckPdfCarrier_ThenLoad(rspCarrier); 

            PageUI.HideProtectorForm();
            PageUI.HideLoadingPanel(); 

        }

    }, 

    BtnMerge_Click: async () => {

        PageUI.ShowLoadingPanel(); 

        let pdfCarrier = new PdfCarrier(); 
        pdfCarrier.SessionId = PageUI.SessionId; 

        if (PageUI.ActiveFiles.length < 2) {
            alert("Please select at least two documents to merge."); 
            PageUI.HideLoadingPanel(); 
            return; 
        }

        for (let i = 0; i < PageUI.ActiveFiles.length; i++) {
            let file = PageUI.ActiveFiles[i]; 
            pdfCarrier.PdfList.push(await PDFMaster.GetPdfFromUUID(file.dataset.uuid));
        }


        let carrier = await PDFMaster.MergeLocal(pdfCarrier); 

        PageUI.CheckPdfCarrier_ThenLoad(carrier);
    },

    BtnSaveAll_Click: async () => {      

        PageUI.ShowLoadingPanel(); 
        PageUI.RemovePdfViewerSource();        

        var carrier = new PdfCarrier(); 
        carrier.SessionId = PageUI.SessionId; 
        
        let query = PDFMaster.PdfTable.getAll();

        query.onsuccess = async (e) => {

            carrier.PdfList = [...e.target.result]; 
            
            // 100% in the browser: zip locally with fflate and download "PDF-Master-Files.zip".
            await PDFMaster.SaveAllLocal(carrier, "PDF-Master-Files.zip");

            PageUI.HideLoadingPanel();             
        };        
    },

    BtnPrint_Click: (e) => {
                 
        let nw = window.open(PageUI.FileUrl, "_blank", "location=0,menubar=0,toolbar=0"); 

        nw.addEventListener("afterprint", (evt) => {
            nw.close();
        });
        nw.addEventListener("load", () => {
            nw.print(); 
        });
        
    },

    BtnRename_Click: async () => {

        try {

            if (PageUI.ActiveFiles.length > 1) {
                alert("Warning! This action will rename all of the selected files. An enumerated suffix will be appened to the filename."); 
            }

            let name = prompt("Please enter a new name for the selected document(s):", "New Name");

            /*name = name.includes(".pdf") ? name : name + ".pdf";*/

            PageUI.ShowLoadingPanel(); 

            let docWrap; 

            for (let i = 0; i < PageUI.ActiveFiles.length; i++) {

                let file = PageUI.ActiveFiles[i]; 

                let tempName = name.includes(".pdf") ? name.replace(".pdf", "") : name; 

                tempName = PageUI.ActiveFiles.length > 1 ? tempName + " (" + (i + 1) + ")" : tempName;

                //tempName += ".pdf";                 

                docWrap = file; 

                let pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid);

                docWrap.dataset.name = tempName; 

                docWrap.querySelector(".doc_lbl").innerHTML = tempName; 

                pdf.Name = tempName; // + ".pdf"; 

                PDFMaster.UpdatePdfInDB(pdf).then(() => {

                    console.log("pdf updated in db successfully");

                }).catch((error) => { PageUI.HideLoadingPanel(); PDFMaster.LogError(error);  }); //is this necessary?
            }

            PageUI.HideLoadingPanel(); 

        }
        catch (error) {
            PageUI.HideLoadingPanel(); 
            PDFMaster.LogError(error);
            console.log(error); 
            //alert(error);
        }

    },

    BtnDelete_Click: async () => {

        if (!confirm("Are you sure you want to delete all selected files?")) return;

        PageUI.ShowLoadingPanel();

        try {
            const selected = [...PageUI.ActiveFiles];

            if (selected.length <= 0) {
                PageUI.ResetForm();
                return;
            }

            // Pick the file to show after deleting: the nearest unselected neighbor
            // of the first selected file (next if there is one, otherwise previous).
            const all = [...PageUI.MyFiles];
            const firstIndex = all.indexOf(selected[0]);
            let neighbor = null;
            for (let i = firstIndex + 1; i < all.length && !neighbor; i++) {
                if (!selected.includes(all[i])) neighbor = all[i];
            }
            for (let i = firstIndex - 1; i >= 0 && !neighbor; i--) {
                if (!selected.includes(all[i])) neighbor = all[i];
            }

            PageUI.RemovePdfViewerSource();

            for (const pdfElement of selected) {
                if (PDFMaster.Database && pdfElement.dataset.uuid) {
                    await PDFMaster.DeleteFromDB(pdfElement.dataset.uuid);
                }
                if (pdfElement.parentNode) pdfElement.parentNode.removeChild(pdfElement);
            }

            if (neighbor && neighbor.parentNode) {
                // Show the remaining neighbor (sets the viewer, blob URL, name, and page count).
                [...PageUI.MyFiles].forEach(f => f.classList.remove("active"));
                neighbor.classList.add("active");
                const neighborPdf = await PDFMaster.GetPdfFromUUID(neighbor.dataset.uuid);
                if (neighborPdf) {
                    PageUI.PdfViewerSource = neighborPdf;
                    PageUI.ActiveUUID = neighborPdf.UUID;
                    PageUI.ActiveFileName = neighborPdf.Name;
                    PageUI.PageCount = neighborPdf.PageCount;
                }
            }
            else {
                PageUI.FileUrl = "";
                PageUI.RotationDegrees = 0;
                PageUI.ActiveFileName = "";
                PageUI.ActiveUUID = "";
                PageUI.IframeSrc = "";
                PageUI.LogoWrap.style.display = "block";
                PageUI.PdfViewer.style.display = "none";
                PageUI.ButtonsWrap.style.display = "block";
                PageUI.IframeWrap.style.display = "none";
            }
        }
        catch (error) {
            PDFMaster.LogError(error);
            console.log(error);
        }
        finally {
            PageUI.HideLoadingPanel();
        }
    },

    BtnReorder_Click: (e) => {

        //console.log(e);

        //console.log(this);

        PageUI.ReorderActive = true; 

        PageUI.BtnReorder.value = "Done"; 

        PageUI.BtnReorder.removeEventListener("click", PageUI.BtnReorder_Click);
        PageUI.BtnReorder.addEventListener("click", PageUI.BtnReorder_Done_Click);

        const activeDoc = PageUI.ActiveFiles[0];        
        const wingLt = document.createElement("div");
        const wingRt = document.createElement("div");

        wingLt.classList.add("wingLt");
        wingRt.classList.add("wingRt");

        activeDoc.firstChild.before(wingLt);         
        wingLt.after(wingRt); 

        const coords = activeDoc.getBoundingClientRect();

        wingLt.style.left = coords.left - wingLt.offsetWidth + "px"; 
        wingRt.style.left = coords.left + activeDoc.offsetWidth + "px"; 

        wingLt.addEventListener("click", PageUI.MoveDocLeft);
        wingRt.addEventListener("click", PageUI.MoveDocRight);

    },

    BtnReorder_Done_Click: async (e) => {

        //console.log(e);

        //console.log(this);
        PageUI.ReorderActive = false; 

        PageUI.BtnReorder.value = "Reorder";

        PageUI.BtnReorder.removeEventListener("click", PageUI.BtnReorder_Done_Click);
        PageUI.BtnReorder.addEventListener("click", PageUI.BtnReorder_Click);

        const allDocs = document.querySelectorAll(".docWrap"); 

        for (let i = 0; i < allDocs.length; i++) {

            let doc = allDocs[i];

            let pdf = await PDFMaster.GetPdfFromUUID(doc.dataset.uuid);             
            pdf.OrderIndex = doc.dataset.index; 
            await PDFMaster.UpdatePdfInDB(pdf);

        }

        PageUI.RemoveWings(); 

    },

    BtnViewErrors_Click: async (e) => {

        try {

            PageUI.ShowLoadingPanel();

            let target = e.target;
            let errors = await PDFMaster.GetErrors();
            let wrapper = document.createElement("div");
            let styles = document.createElement("style");
            let resp = await fetch("/styles/errors.css");
            let css = await resp.text();     

            let script = document.createElement("script");
            resp = null;             
            resp = await fetch("/scripts/error-helper.js");
            let js = await resp.text();
            script.innerHTML = js;             

            styles.innerHTML = css;
            wrapper.appendChild(styles);
            wrapper.appendChild(script); 

            let content = document.createElement("div");
            content.id = "errorContent";

            let errorCarrier = new ErrorCarrier(); 
            errorCarrier.ErrorList = [...errors]; 

            let btn = document.createElement("input"); 
            btn.type = "button"; 
            btn.value = "Send Error Log";             
            btn.dataset.errorLog = JSON.stringify(errorCarrier);
            btn.setAttribute("onclick", "SendErrorLog(this.dataset.errorLog)");

            content.appendChild(btn); 

            let table = document.createElement("table");

            table.innerHTML = "<tr><th>Date</th><th>Error</th></tr>";

            for (let i = 0; i < errors.length; i++) {

                let rec = errors[i];

                let row = document.createElement("tr");

                let dateCell = document.createElement("td");
                let errCell = document.createElement("td");

                dateCell.innerHTML = rec.date.toLocaleString();
                errCell.innerHTML = rec.error;

                row.appendChild(dateCell);
                row.appendChild(errCell);

                table.appendChild(row);
            }

            content.appendChild(table);

            wrapper.appendChild(content);

            const blob = new Blob([wrapper.innerHTML], { type: "text/html" });

            const url = URL.createObjectURL(blob);
            
            target.setAttribute("href", url);

            target.removeEventListener("click", PageUI.BtnViewErrors_Click);

            target.addEventListener("click", PageUI.LoadLocalResource);

            target.click();

            target.removeEventListener("click", PageUI.LoadLocalResource);

            target.addEventListener("click", PageUI.BtnViewErrors_Click);

            target.removeAttribute("href");

            PageUI.IframeMain.style.display = "block"; 

            PageUI.HideLoadingPanel();
        }
        catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error); 
            console.log(error); 
        }

    },

    MoveDocLeft: async (e) => {

        const activeDoc = PageUI.ActiveFiles[0];
        const prevDoc = activeDoc.previousSibling; 

        if (!prevDoc) return; 

        const activeIndex = activeDoc.dataset.index;
        const prevIndex = prevDoc.dataset.index; 

        activeDoc.dataset.index = prevIndex; 
        prevDoc.dataset.index = activeIndex; 

        activeDoc.parentNode.insertBefore(activeDoc, prevDoc); 

        //PageUI.RemoveWings(); 

    },

    MoveDocRight: async (e) => {

        const activeDoc = PageUI.ActiveFiles[0];
        const nextDoc = activeDoc.nextSibling;

        if (!nextDoc) return;

        const activeIndex = activeDoc.dataset.index;
        const nextIndex = nextDoc.dataset.index;

        activeDoc.dataset.index = nextIndex;
        nextDoc.dataset.index = activeIndex;

        activeDoc.parentNode.insertBefore(nextDoc, activeDoc);

        //PageUI.RemoveWings();

    },

    RemoveWings: () => {

        const wings = PageUI.MyFilesContainer.querySelectorAll(".wingLt, .wingRt");

        wings.forEach(wing => {
            wing.parentNode.removeChild(wing);
        });

    },

    Populate_FileExplorer: async (pdfCarrier, activePdf) => {

        if (pdfCarrier.Result == "success") {

            PageUI.ClearActiveDocuments(); 

            //PageUI.FileExplorer.addEventListener("selectstart", (e) => {
            //    e.preventDefault();
            //    if (window.getSelection) { window.getSelection().removeAllRanges(); }
            //    else if (document.selection) { document.selection.empty(); }
            //});

            if (pdfCarrier.PdfList.length > 1) {
                pdfCarrier.PdfList.sort((a, b) => a.OrderIndex - b.OrderIndex); 
            }

            for (let i = 0; i < pdfCarrier.PdfList.length; i++) {

                let pdf = pdfCarrier.PdfList[i]; 

                if (!pdf.UUID) pdf.UUID = crypto.randomUUID(); 
                if (!pdf.SessionId) pdf.SessionId = PageUI.SessionId; 
                if (!pdf.OrderIndex) pdf.OrderIndex = i; 

                if (!pdf.Base64Url) {
                    pdf.Base64Url = await PDF.GetBase64Url(pdf); 
                }

                if (!pdf.BlobUrl) {
                    pdf.BlobUrl = Base64ToObjectUrl(pdf.Base64Url);
                }

                let exists = Boolean(await PDFMaster.CheckForRecordInDB(pdf)); 

                if (!exists) {                    
                    PDFMaster.SaveToDB(pdf);                     
                }

                //console.log("Blob Size: " + pdf.BlobSize); 

                let docWrap = document.createElement("div");
                //docWrap.id = pdf.UUID; //I could make the pdf uuid the element id for easy access and stuff.....I mean....
                docWrap.classList.add("docWrap");
                docWrap.setAttribute("draggable", "true"); 
                docWrap.dataset.index = i; 
                docWrap.dataset.uuid = pdf.UUID;
                docWrap.dataset.url = pdf.RelativePath;
                docWrap.dataset.name = pdf.Name;
                docWrap.dataset.pageCount = pdf.PageCount;
                docWrap.dataset.degRotated = pdf.DegreesRotated;

                let hiddenInput = document.createElement("input");
                hiddenInput.type = "hidden";
                hiddenInput.value = pdf.Base64Url;

                let icon = document.createElement("div");
                icon.classList.add("doc");

                let lbl = document.createElement("span");
                lbl.classList.add("doc_lbl");
                lbl.innerHTML = pdf.Name.replace(".pdf", ""); 

                docWrap.addEventListener("dragstart", PageUI.DragElement_Start); 
                docWrap.addEventListener("dragover", PageUI.DragElement_Over); 
                docWrap.addEventListener("dragleave", PageUI.DragElement_Leave);                 
                docWrap.addEventListener("drop", PageUI.DragElement_Drop); 
                //docWrap.addEventListener("dragend", PageUI.DragElement_End); 
                //docWrap.addEventListener("touchmove", (e) => {

                //    e.preventDefault(); 

                //    //let myDoc = e.target;
                //    //myDoc.style.position = "absolute";

                //    let touch = e.touches[0]; 

                //    //myDoc.style.left = touch.clientX + "px";
                //    //myDoc.style.top = touch.clientY + "px";

                //    console.log("x: " + touch.clientX); 
                //    console.log("y: " + touch.clientY); 


                //});


                docWrap.addEventListener("click", (e) => {
                    PageUI.Document_Click(docWrap, pdf, e.shiftKey);
                });

                docWrap.addEventListener("touchstart", (e) => {                    
                    PageUI.TouchTimer = setTimeout(() => {
                        e.preventDefault(); 
                        console.log("Long press detected.");                         
                        PageUI.Document_Click(docWrap, pdf, true);                                                                       
                    }, 500); 
                }); 

                docWrap.addEventListener("touchend", (e) => {
                    clearTimeout(PageUI.TouchTimer); 
                    //PageUI.DragElement_Drop(e); 
                });
               
                docWrap.appendChild(hiddenInput);
                docWrap.appendChild(icon);
                docWrap.appendChild(lbl);

                if (pdf == activePdf) {
                    docWrap.classList.add("active");
                }

                PageUI.MyFilesContainer.appendChild(docWrap); 
            }
        }
        else {
            alert("Error " + pdfCarrier.ErrorMsg);
        }

    },
  
    Document_Click: async (docWrap, pdf, shiftKey) => {

        PageUI.RemovePdfViewerSource();

        PageUI.IframeSrc = ""; 
        PageUI.IframeMain.style.display = "none";    
        PageUI.LogoWrap.style.display = "none"; 
        PageUI.PdfViewer.style.display = "block"; 

        //if (e.pointerType === "touch") {
        //    console.log("touch input");
        //}

        if (!shiftKey) {
            let parent = docWrap.parentNode;
            parent.childNodes.forEach(child => {
                if (child.nodeType != Node.TEXT_NODE) {
                    child.classList.remove("active");                    
                }
            });
        }
               


        PageUI.PdfViewerSource = pdf; 
        
        
        PageUI.ActiveUUID = pdf.UUID;
        PageUI.ActiveFileName = pdf.Name;
        PageUI.PageCount = pdf.PageCount;

        docWrap.classList.toggle("active");

        PageUI.HideLoadingPanel();

        if (PageUI.ReorderActive === "true") {
            PageUI.RemoveWings();
            PageUI.BtnReorder_Click();
        }

    },

    LoadLocalResource: (e) => {
        //console.log(this); 
        e.preventDefault(); 
        PageUI.RemovePdfViewerSource();

        PageUI.LogoWrap.style.display = "none";
        PageUI.IframeWrap.style.display = "block";
        PageUI.PdfViewer.style.display = "none";         
                
        if (e.target.href) {
            PageUI.IframeSrc = e.target.href;
            Animations.HideButtonsWrap();            
        }               
    },

    Load_PdfCarrier: async (pdfCarrier) => {

        try {
            if (pdfCarrier.HasError) { alert(pdfCarrier.ErrorMsg); return; }

            if (pdfCarrier.Result == "success") {

                let lastPdf = pdfCarrier.PdfList[pdfCarrier.PdfList.length - 1];

                PageUI.RemovePdfViewerSource();


                PageUI.PdfViewerSource = lastPdf; 

                PageUI.FileUrl = lastPdf.RelativePath;

                PageUI.ActiveFileName = lastPdf.Name;

                PageUI.PageCount = lastPdf.PageCount;

                PageUI.ActiveUUID = lastPdf.UUID;

                PageUI.Populate_FileExplorer(pdfCarrier, lastPdf);
            }
        }
        catch (error) {
            PageUI.HideLoadingPanel(); 
            PDFMaster.LogError(error);
            console.log(error); 
            PageUI.HideLoadingPanel(); 
        }

    },

    RefreshPage: () => {        
        window.location.reload();     
    },

    ClearCache: async () => {
        if (confirm("Are you sure you want to clear the cache and reload the app?")) {

            // Delete every PDF Master cache (whatever its version name).
            const keys = await caches.keys();
            await Promise.all(keys.map(key => caches.delete(key)));
            window.location.reload(); 
        }
    }, 

    ClearData: () => {   
        if (confirm("Are you sure you want to clear the app data? Any unsaved documents will be lost.")) {
            PDFMaster.PdfTable.clear();
            PDFMaster.ErrorTable.clear(); 
            window.localStorage.clear();
            window.location.reload(); 
        }
    },

    ClearSession: () => {
        if (confirm("Are you sure you want to clear you session? This will remove all documents stored locally. Any unsave work will be lost.")) {
            window.sessionStorage.clear(); 
            window.location.reload(); 
        }
    }, 

    ClearAll: async () => {
        if (confirm("Are you sure you want to delete all data? Any unsaved work will be lost.")) {
            PageUI.ShowLoadingPanel();
            const keys = await caches.keys();
            await Promise.all(keys.map(key => caches.delete(key)));
            console.log("Cache cleared."); 
            PDFMaster.PdfTable.clear(); 
            console.log("Data cleared."); 
            window.sessionStorage.clear();
            console.log("Session cleared."); 
            window.localStorage.clear(); 
            console.log("Reloading in 2 seconds.");            
            window.setTimeout(() => {                 
                window.location.reload(); 
            }, 2000);
        }
    },
    
    ResetForm: () => {

        PageUI.RemovePdfViewerSource();
        PageUI.FileUrl = "";
        PageUI.RotationDegrees = 0;
        PageUI.ActiveFileName = "";
        PageUI.IframeSrc = ""; 
        PageUI.LogoWrap.style.display = "block";
        PageUI.PdfViewer.style.display = "none";
        PageUI.ButtonsWrap.style.display = "block";
        PageUI.IframeWrap.style.display = "none";
        PageUI.HideLoadingPanel(); 
        /*PageUI.PdfVieweriFrame.style.display = "none";*/
        /*PageUI.PdfViewerEmbed.style.display = "none";   */
        
        PageUI.HideSplitForm();
        PageUI.HideProtectorForm();
        PageUI.RemoveDragStyles();

        
        PageUI.UploadControl.addEventListener("change", (evt) => {
            PageUI.FileSelect_Change(evt.target.files);
        });

        let btns = PageUI.ButtonsWrap.getElementsByTagName("input");

        for (let i = 0; i < btns.length; i++) {
            let btn = btns[i];
            btn.removeAttribute("disabled");
            btn.removeAttribute("target");
        }

        let myFilesDiv = document.querySelector("#myFiles"); 

        while (myFilesDiv.firstChild) {
            myFilesDiv.removeChild(myFilesDiv.lastChild)
        }

        PageUI.PageUI_Load();
    },

    RemoveDragStyles: () => {
        /*let pdfWrap = document.querySelector("#pdfWrap");*/
        PageUI.PdfWrap.classList.remove("drag");
        let dragPanel = document.querySelector("#dragPanel");
        dragPanel.style.display = "none";
    },

    Drag_Over: (e) => {

        e.preventDefault();

        this.classList.add("drag");

        let dragPanel = document.querySelector("#dragPanel");
        dragPanel.style.display = "block";
    },

    Drag_Drop: (e) => {

        e.preventDefault();
        e.target.classList.remove("drag");

        let dragPanel = document.querySelector("#dragPanel");
        dragPanel.style.display = "none";

        let files = e.dataTransfer.files; 
        PageUI.FileSelect_Change(files); 
    },

    ShowLoadingPanel: () => {
        PageUI.LoadingPanel.style.display = "block"; 
    }, 

    HideLoadingPanel: () => {        
        PageUI.LoadingPanel.style.display = "none";        
    },


    DragElement: {},
    DragElementIndex: {},

    DragElement_Start: (e) => {
        /*e.preventDefault();*/
        PageUI.FileExplorer.removeEventListener("dragover", PageUI.Drag_Over);
        PageUI.FileExplorer.removeEventListener("drop", PageUI.Drag_Drop);
        PageUI.DragElement = e.target; 
        PageUI.DragElementIndex = e.target.dataset.index; 
        e.dataTransfer.effectAllowed = "move"; 
        e.target.style.opacity = "0.5";       
        PageUI.DragElement.classList.add("hideDoc"); 

    }, 

    DragElement_Over: (e) => {
        e.preventDefault(); 
        e.dataTransfer.dropEffect = "move";         
        e.target.style.boxShadow = "10px 0px 20px #333, 0px 10px 20px #333, 0px -10px 20px #333, 0px -10px 20px #333";
        e.target.style.opacity = "0.5";
    },

    DragElement_Leave: (e) => {
        e.preventDefault(); 
        e.target.style.boxShadow = "none";
        e.target.style.opacity = "1";
    },

    DragElement_Drop: async (e) => {

        e.preventDefault(); 

        e.target.style.boxShadow = "none";     
        e.target.style.opacity = "1";
        const targetEl = e.target.parentNode;     
        PageUI.DragElement.classList.remove("hideDoc"); 


        let dragElemIndex = parseInt(PageUI.DragElementIndex); 
        let targElemIndex = parseInt(targetEl.dataset.index); 

        PageUI.MyFilesContainer.removeChild(PageUI.DragElement);
        
        if (dragElemIndex > targElemIndex) {

            targetEl.before(PageUI.DragElement);             
        }
        else {
            targetEl.after(PageUI.DragElement);            
        }

        PageUI.DragElement.style.opacity = "1";

        //let i = 0; 
        //PageUI.MyFiles.forEach(async file => {
        //    let pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid);             
        //    pdf.OrderIndex = i;
        //    file.dataset.index = i; 
        //    await PDFMaster.SaveToDB(pdf); 
        //    i++; 
        //});

        //for (let i = 0; i < PageUI.MyFiles.length; i++) {
        //    let file = PageUI.MyFiles[i];
        //    let pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid);
        //    pdf.OrderIndex = i;
        //    file.dataset.index = i;
        //    await PDFMaster.UpdatePdfInDB(pdf); 
        //}


        window.setTimeout(() => { 
            PageUI.FileExplorer.addEventListener("dragover", PageUI.Drag_Over);
            PageUI.FileExplorer.addEventListener("drop", PageUI.Drag_Drop);          
            PageUI.SaveDocumentOrder(); 
        }, 200);
    },

    SaveDocumentOrder: async () => {
        for (let i = 0; i < PageUI.MyFiles.length; i++) {
            let file = PageUI.MyFiles[i];
            let pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid);
            pdf.OrderIndex = i;            
            file.dataset.index = i;
            await PDFMaster.UpdatePdfInDB(pdf);
        }
    }, 

    DragElement_End: (e) => {

        //PageUI.DragElement.style.opacity = "1";

        //PageUI.FileExplorer.addEventListener("dragover", PageUI.Drag_Over);

        //PageUI.FileExplorer.addEventListener("drop", PageUI.Drag_Drop);
    },

    Remove: () => {

        let targetId = document.querySelector("#selectedMergeFile").value;
        let target = document.getElementById(targetId);
        let parent = target.parentNode; 

        let pdfPreviewer = document.querySelector("#mergePreview"); 
        let activePdf = pdfPreviewer.getAttribute("data").replace("#toolbar=0", ""); 
        let targetPdf = target.dataset.url; 

        if (activePdf === targetPdf) {

            document.querySelector("#pdfPreview").removeChild(pdfPreviewer); 
        }

        parent.removeChild(target); 

    }, 

    Split_BurstPages: () => {

        PageUI.TxtSplitPages = ""; 

        let count = PageUI.LblPageCount; 

        for (let i = 0; i < count; i++) {
            PageUI.TxtSplitPages += (i + 1); 
            if (i + 1 < count) PageUI.TxtSplitPages += ", "; 
        }       
    },

    Split_EvenPages: () => {

        PageUI.TxtSplitPages = ""; 
        let count = PageUI.LblPageCount; 

        for (let i = 0; i < count; i++) {
            if (i % 2 != 0) {
                PageUI.TxtSplitPages += (i + 1);

                if (i + 2 < count) PageUI.TxtSplitPages += ", "; 

            }
        } 
    },

    Split_OddPages: () => {

        PageUI.TxtSplitPages = ""; 
        let count = PageUI.LblPageCount;

        for (let i = 0; i < count; i++) {

            if (i % 2 == 0) {
                PageUI.TxtSplitPages += (i + 1); 
                if (i + 2 < count) PageUI.TxtSplitPages += ", "; 
            }
        } 
    }, 

    ClearActiveDocuments: () => {        

        PageUI.MyFilesContainer.childNodes.forEach(child => {
            child.classList.remove("active"); 
        });

        if (PageUI.ActiveFiles.length < PageUI.MyFiles.length) {

            PageUI.BtnSelectAll.value = "Select All"; 
            PageUI.BtnSelectAll.removeEventListener("click", PageUI.ClearActiveDocuments); 
            PageUI.BtnSelectAll.addEventListener("click", PageUI.SelectAllDocuments); 
        }

    }, 

    SelectAllDocuments: (e) => {

        PageUI.MyFilesContainer.childNodes.forEach(child => {
            child.classList.add("active");
        });

        if (PageUI.MyFiles.length === PageUI.ActiveFiles.length) {

            //all files are alread selected.
            PageUI.BtnSelectAll.value = "Deselect All"
            PageUI.BtnSelectAll.removeEventListener("click", PageUI.SelectAllDocuments); 
            PageUI.BtnSelectAll.addEventListener("click", PageUI.ClearActiveDocuments); 

        }
    }, 

    Share_Document: async (e) => {

        if (navigator.share) {

            let activeDoc = PageUI.ActiveFiles[0];

            let doc = {
                //files: docList,
                title: activeDoc.dataset.name, //PageUI.OGfilename,
                text: "A document shared from Schuff Software's PDF Master App",
                url: location.protocol + "//" + location.host + PageUI.FileUrl
            };

            if (navigator.canShare && navigator.canShare(doc)) {

                navigator.share(doc).then(() => {

                    console.log("Document shared successfully.");
                }).catch((error) => {
                    PageUI.HideLoadingPanel(); 
                    PDFMaster.LogError(error);
                    console.log(error); 
                    PageUI.HideLoadingPanel(); 
                    //alert(error); 
                });
            }
        }

    }, 

    RequestInstall: async (e) => {

        try {            

            const promptExists = AppStatus.PromptObj !== null ? true : false;

            if (!AppStatus.IsChromeBrowser) {
                alert("Unable to install this app from this browser. Please try with the Google Chrome or Microsoft Edge browsers."); 
                return; 
            }

            if (!promptExists) {
                alert("Unable to install app at this time. Please refresh the page and try again."); 
                return; 
            }

            if (AppStatus.AppInstalled) {
                alert("This App is already installed."); 
                return; 
            }
                        
            AppStatus.PromptObj.prompt();

            /*window.localStorage.setItem("InstallPrompted", true);*/
            AppStatus.InstallPrompted = true;

            let result = await AppStatus.PromptObj.userChoice;

            if (result.outcome === "accepted") {
                console.log("User accepted the install prompt");
                AppStatus.AppInstalled = true;
                AppStatus.PromptObj = null;
            }
            else {
                console.log("User dismissed the install prompt");
                AppStatus.AppInstalled = false;
            }
                       
        }
        catch (error) {
            PDFMaster.LogError(error); 
            console.log(error);
        }

    }

};

