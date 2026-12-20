/***********************************************
 *  PDF Master PWA
 *  PdfMaster.js  (A javascript class).
 *  Marcus Schuff dba Schuff Software Company
 * 
 ***********************************************/

/* PdfMaster Class */

class PdfMaster {

    static DB_NAME = "PdfMaster_db"; 
    static DB_VERSION = 2; 
    static DB_TABLE_NAME = "PDFs"; 
    static DB_TABLE_KEY = "UUID"; 
    static ERROR_TABLE_NAME = "ErrorLog";
    static ERROR_TABLE_KEY = "id";

    Connection; 
    Database;    

    get PdfTable() {
        const transaction = this.Database.transaction([PdfMaster.DB_TABLE_NAME], "readwrite");
        const table = transaction.objectStore(PdfMaster.DB_TABLE_NAME); 
        return table; 
    }

    get ErrorTable() {
        const transaction = this.Database.transaction([PdfMaster.ERROR_TABLE_NAME], "readwrite");
        const table = transaction.objectStore(PdfMaster.ERROR_TABLE_NAME);
        return table;
    }

    constructor() {
        //console.log("Initiating new instance of PdfMaster"); 

        this.Connection = window.indexedDB.open(PdfMaster.DB_NAME, PdfMaster.DB_VERSION);

        this.Connection.onsuccess = (e) => {
            console.log("IndexDB connection succeeded"); 
            this.Database = e.target.result;  

            this.Database.onversionchange = (e) => {
                this.Database.close(); 
                NotifyToast("info", "Database updated", "A newer version of PDF Master is ready. Refreshing…");
            };

        }

        this.Connection.onerror = (error) => {
            //this.LogError(error);
            console.log(error); 
            console.error("Why didn't you allow my web app to use IndexedDB?!");
        };

        this.Connection.onupgradeneeded = (e) => {

            //alert("The database is out of date. The old database will be removed and a new one created. Any unsaved documents will be lost. Sorry.");

            console.log("Database upgrading..."); 

            // Save the IDBDatabase interface
            const db = e.target.result;

            //check if the object store already exists.
            if (db.objectStoreNames.contains(PdfMaster.DB_TABLE_NAME)) {
                db.deleteObjectStore(PdfMaster.DB_TABLE_NAME);
            }

            if (db.objectStoreNames.contains(PdfMaster.ERROR_TABLE_NAME)) {
                db.deleteObjectStore(PdfMaster.ERROR_TABLE_NAME);
            }

            // Create an objectStore for this database
            db.createObjectStore(PdfMaster.DB_TABLE_NAME, { keyPath: PdfMaster.DB_TABLE_KEY });
            db.createObjectStore(PdfMaster.ERROR_TABLE_NAME, { keyPath: "id", autoIncrement: true });
            
            console.log("Object Stores created."); 

        };

        this.Connection.onblocked = (event) => {
            // If some other tab is loaded with the database, then it needs to be closed
            // before we can proceed.
            NotifyToast("warning", "Database busy", "Please close other tabs with PDF Master open.");
        };
    }         

     async LogError(error) {

        try {
            
            //let errorLog = {
            //    error: error,
            //    date: new Date()
            //};

            let myError = new MyError(); 
            myError.error = error.toString();  
            myError.date = new Date(); 

            console.log("%cLogging %s.", "color:yellow; background-color:darkred; font-weight:bold; font-size:1.5em;", error);

            //console.log(error); 

            let resp = this.ErrorTable.add(myError);

            resp.onsuccess = (e) => {
                console.log("Error logged successfully!");
            };
            
        } 
        catch (err) {
            console.error("Error logging error: " + err); 
        }        

    }

    // No server session any more: PDFs live only in this browser's IndexedDB.
    GetSessionId() {
        return crypto.randomUUID();
    }

    async CheckForRecordInDB(pdf) {

        try {
            if (!pdf.UUID) return false;

            let req = PDFMaster.PdfTable.get(pdf.UUID);

            return new Promise(resolve => {

                req.onsuccess = e => {

                    //console.log(e); 

                    if (!e.target.result) {
                        resolve(false);
                        return;
                    }

                    if (e.target.result.UUID) {

                        resolve(true);
                    }
                    else {
                        resolve(false);
                    }
                };
            });
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }

    }

    async GetPdfFromUUID(uuid) {
        try {
            if (!uuid) return false;

            let req = PDFMaster.PdfTable.get(uuid);

            return new Promise(resolve => {

                req.onsuccess = e => {

                    let pdf = e.target.result

                    if (!pdf) {
                        return;
                    }

                    if (pdf.UUID) {

                        resolve(pdf);
                    }
                };
            });
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }

    }    
        
    SaveToDB(pdf) {                

        try {
            let req = this.PdfTable.add(pdf);

            return new Promise((resolve) => {

                req.onsuccess = (e) => {
                    console.log("Successfully saved: " + e.target.result + " in database.");
                    resolve(e.target.result);
                };

                req.onerror = (e) => {
                    console.log("There was an error saving: " + e.target.result + " in database.");
                    this.LogError(e);
                    NotifyToast("error", "Storage error", String(e));
                };
            });
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }
    }


    async GetErrorCount() {

        try {

            let recordCount = 0;

            let countReq = this.ErrorTable.count();

           
            return new Promise(resolve => {

                countReq.onsuccess = e => {

                    recordCount = e.target.result;

                    resolve(recordCount);
                };

            }); 

        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }

    }


    async GetErrors() {

        try {

            let recordCount = await this.GetErrorCount();                       

            if (recordCount === 0) {                    
                NotifyToast("info", "Error Log", "No errors recorded.");
                return;
            }



            //Get all the errors and stuff I mean....
            let req = this.ErrorTable.getAll();

            return new Promise((resolve, reject) => {

                req.onsuccess = e => {

                    let errors = e.target.result;

                    resolve(errors || []);
                };

                req.onerror = e => { reject(e); };

            });
            
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }

    }


    async UpdatePdfInDB(pdf) {

        try {
            if (!pdf) return;
            if (!pdf.UUID) return;

            let req = PDFMaster.PdfTable.put(pdf);

            return new Promise((resolve, reject) => {
                req.onsuccess = (e) => {
                    resolve(e.target.result);
                };

                req.onerror = (error) => {
                    reject(false);
                    this.LogError(error);
                    console.log(error); 
                };
            });
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }
    }

    // Alias used by the document-list Delete button (scripts/main.js DeleteSingleRow).
    async DeletePdfFromDB(uuid) {
        return this.DeleteFromDB(uuid);
    }

    async ClearAllPdfsFromDB() {
        await this.PdfTable.clear();
    }

    async DeleteFromDB(uuid) {
        try {
            if (!uuid) { console.log("No UUID found."); return; }            
            await this.PdfTable.delete(uuid);             
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }
    }

    /* Begin Static Function */ 

    static Save(obj, name) {
        try {
            let link = document.createElement("a");
            let url = URL.createObjectURL(obj);
            link.href = url;
            link.download = name;
            link.click();
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }
    }

    /* Big Rotate Functions */

    async RotateLocal(pdfCarrier) {
        try {
            let responseCarrier = new PdfCarrier();
            let helper = new PdfLibHelper();

            for (let i = 0; i < pdfCarrier.PdfList.length; i++) {

                let pdf = await helper.RotatePdf(pdfCarrier.PdfList[i]);
                
                responseCarrier.PdfList.push(pdf);
            }
            
            return responseCarrier;
        }
        catch (error) {
            this.LogError(error);            
            console.log(error);
            pdfCarrier.HasError = true;
            pdfCarrier.ErrorMsg = "Could not rotate this PDF.";
            return pdfCarrier;
        }
    }

    /* Begin Split Functions */

    async SplitLocal(pdfCarrier, pageList) {
        try {

            let responseCarrier = new PdfCarrier(); 
            let helper = new PdfLibHelper();

            let ogPdf = pdfCarrier.PdfList[0];

            responseCarrier.PdfList = await helper.SplitPdf(ogPdf, pageList); 


            return responseCarrier;
        }
        catch (error) {
            this.LogError(error);
            console.log(error);
            pdfCarrier.HasError = true;
            pdfCarrier.ErrorMsg = "Could not split this PDF.";
            return pdfCarrier;
        }
    }


    /* Begin Protect Functions (100% client-side, AES-256 via @pdfsmaller/pdf-encrypt) */

    static #encryptLoader = null;

    // Lazy-load the vendored encryption library the first time Protect is used.
    static LoadEncryptLibrary() {
        if (window.PDFEncrypt) return Promise.resolve(window.PDFEncrypt);
        if (!PdfMaster.#encryptLoader) {
            PdfMaster.#encryptLoader = new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = "/vendor/pdf-encrypt.umd.js";
                script.onload = () => window.PDFEncrypt ? resolve(window.PDFEncrypt) : reject(new Error("PDFEncrypt failed to load."));
                script.onerror = () => { PdfMaster.#encryptLoader = null; reject(new Error("Could not load /vendor/pdf-encrypt.umd.js")); };
                document.head.appendChild(script);
            });
        }
        return PdfMaster.#encryptLoader;
    }

    static #zipLoader = null;

    // Lazy-load the vendored zip library (fflate) the first time Save Selected is used.
    static LoadZipLibrary() {
        if (window.fflate) return Promise.resolve(window.fflate);
        if (!PdfMaster.#zipLoader) {
            PdfMaster.#zipLoader = new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = "/vendor/fflate.umd.js";
                script.onload = () => window.fflate ? resolve(window.fflate) : reject(new Error("fflate failed to load."));
                script.onerror = () => { PdfMaster.#zipLoader = null; reject(new Error("Could not load /vendor/fflate.umd.js")); };
                document.head.appendChild(script);
            });
        }
        return PdfMaster.#zipLoader;
    }

    static DataUrlToBytes(dataUrl) {
        const b64 = dataUrl.includes(",") ? dataUrl.substring(dataUrl.indexOf(",") + 1) : dataUrl;
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    static BytesToDataUrl(bytes) {
        let bin = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return "data:application/pdf;base64," + btoa(bin);
    }

    /*
     * Encrypts every PDF in pdfCarrier in the browser with AES-256.
     * options: { ownerPassword, allowPrinting, allowCopying, allowModifying,
     *            allowAnnotating, allowFillingForms }
     * Returns a new carrier of new "_Protected" PDFs (originals are kept), like Rotate/Split/Merge.
     */
    async ProtectLocal(pdfCarrier, password, options = {}) {
        const responseCarrier = new PdfCarrier();
        try {
            if (!password && !options.ownerPassword) throw new Error("A password is required to protect a PDF.");

            const PDFEncrypt = await PdfMaster.LoadEncryptLibrary();

            const encOptions = {
                algorithm: "AES-256",
                ownerPassword: options.ownerPassword || password,
                allowPrinting: options.allowPrinting !== false,
                allowCopying: options.allowCopying !== false,
                allowModifying: options.allowModifying !== false,
                allowAnnotating: options.allowAnnotating !== false,
                allowFillingForms: options.allowFillingForms !== false
            };

            for (let i = 0; i < pdfCarrier.PdfList.length; i++) {
                const src = pdfCarrier.PdfList[i];
                const bytes = PdfMaster.DataUrlToBytes(src.Base64Url);
                const encrypted = await PDFEncrypt.encryptPDF(bytes, password || "", encOptions);

                const pdf = new PDF();
                pdf.UUID = crypto.randomUUID();
                pdf.SessionId = src.SessionId;
                pdf.Name = PdfName.Base(src.Name) + "_Protected.pdf";
                pdf.Base64Url = PdfMaster.BytesToDataUrl(encrypted);
                pdf.BlobUrl = Base64ToObjectUrl(pdf.Base64Url);
                pdf.PageCount = src.PageCount;
                pdf.Base64Size = pdf.Base64Url.length;
                pdf.IsProtected = true;
                responseCarrier.PdfList.push(pdf);
            }

            responseCarrier.Result = "success";
            responseCarrier.Action = "Protect";
            return responseCarrier;
        }
        catch (error) {
            this.LogError(error);
            console.log(error);
            responseCarrier.HasError = true;
            responseCarrier.Result = "failed";
            responseCarrier.ErrorMsg = "There was an error protecting your PDF: " + (error && error.message ? error.message : error);
            return responseCarrier;
        }
    }


    /* Begin Merge Functions */

    async MergeLocal(pdfCarrier) {

        try {

            let helper = new PdfLibHelper();            
            let pdf = await helper.MergePdf(pdfCarrier.PdfList);  
            pdfCarrier.PdfList = [];            
            pdfCarrier.PdfList.push(pdf); 
            return pdfCarrier;
        }
        catch (error) {
            this.LogError(error);
            console.log(error);
            pdfCarrier.HasError = true;
            pdfCarrier.ErrorMsg = "Could not merge these PDFs.";
            return pdfCarrier;
        }

    }

    /* Begin IO Functions */

    /*
     * Zips every PDF in pdfCarrier in the browser (fflate) and downloads it as
     * zipName ("PDF-Master-Selected.zip" for Save Selected). Nothing is uploaded.
     */
    async SaveAllLocal(pdfCarrier, zipName = "PDF-Master-Files.zip") {
        try {
            const fflate = await PdfMaster.LoadZipLibrary();
            const files = {};
            const used = new Set();

            for (let i = 0; i < pdfCarrier.PdfList.length; i++) {
                const pdf = pdfCarrier.PdfList[i];
                if (!pdf || !pdf.Base64Url) continue;

                let name = PdfName.WithExtension(pdf.Name, "Document " + (i + 1));

                // keep duplicate names from overwriting each other inside the zip
                if (used.has(name.toLowerCase())) {
                    const base = name.replace(/\.pdf$/i, "");
                    let n = 2;
                    while (used.has((base + " (" + n + ").pdf").toLowerCase())) n++;
                    name = base + " (" + n + ").pdf";
                }
                used.add(name.toLowerCase());

                // PDFs are already compressed: store them (level 0) for speed.
                files[name] = [PdfMaster.DataUrlToBytes(pdf.Base64Url), { level: 0 }];
            }

            if (Object.keys(files).length === 0) {
                NotifyToast("info", "Nothing to save", "Add at least one PDF first.");
                return null;
            }

            const zipped = fflate.zipSync(files);
            const blob = new Blob([zipped], { type: "application/zip" });
            PdfMaster.Save(blob, zipName);
            return { count: Object.keys(files).length, size: zipped.length };
        }
        catch (error) {
            this.LogError(error);
            console.log(error);
            NotifyToast("error", "ZIP failed", "There was an error creating the ZIP file.");
            return null;
        }
    }

    async Download(file, name) {

        try {
            //let file = PageUI.FileUrl; 
            //let name = PageUI.OGfilename; 

            if (!file) {
                NotifyToast("warning", "No document selected", "Select a PDF before saving.");
                return;
            }

            let resp = await fetch(file);
            let result = await resp.blob();

            // Always download with a safe name ending in ".pdf".
            PdfMaster.Save(result, PdfName.WithExtension(name));
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
        }

    }

    async GetPageCount(pdfSrc) {
        try {
            const target = await fetch(pdfSrc).then(res => res.arrayBuffer());
            const pdfDoc = await PDFLib.PDFDocument.load(target, { ignoreEncryption: true });
            return pdfDoc.getPageCount();
        }
        catch (error) {
            this.LogError(error);
            console.log(error); 
            return 0; 
        }
    }

}
