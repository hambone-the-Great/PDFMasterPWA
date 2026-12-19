class PdfCarrier {

    constructor() {
        //console.log("Initiating new instance of PdfCarrier class.");
    }

    Result = "";
    HasError = false;
    ErrorMsg = "";
    PdfList = [];
    PdfListZipPath = "";
    FileCount = 0;
    Action = "";
    SessionId = "";
}

class PDF {

    constructor() {
        //console.log("Initiating new instance of PDF class.");
    }

    UUID = "";
    SessionId = "";
    Name = "";
    RelativePath = "";
    ServerPath = "";
    Base64Url = "";
    BlobUrl = ""; 
    PageCount = 0;
    DegreesRotated = 0;            
    Base64Size = 0;
    FileSize = 0;
    OrderIndex = 0;
    Uploaded = false;
    IsProtected = false;

    static async GetBase64Url(_pdf) {        
        if (!_pdf) { console.log("PDF cannot be null."); return; }
        let obj = Object.getPrototypeOf(_pdf);
        if (obj !== PDF) { console.log("Object is not of type PDF."); return; }
        if (!_pdf.RelativePath) { console.log("PDF relative path not found."); return; }

        try {
            let req = await fetch(_pdf.RelativePath);
            let file = await req.blob();
            _pdf.Base64Url = await ReadFile(file);
        }
        catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "PDF Error", String(error));
        }

        return _pdf.Base64Url;

    }

}

class ErrorCarrier {

    constructor() {
        //console.log("Initiating new instance of ErrorCarrier class.");
    }

    ErrorList = []; 
    
}

class MyError {

    constructor() {
        //console.log("Initiating new instance of MyError class.");
    }

    error = ""; 
    date = new Date(); 

}


//Send in a file blob, and get a Base64Url String back. 
const ReadFile = (file) => new Promise((resolve, reject) => {
    //console.log("Getting Base 64 from file");
    const reader = new FileReader();
    reader.onload = (evt) => resolve(evt.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
}); 

const GetImageData = (file) => new Promise((resolve, reject) => {

    const img = document.createElement("img");
    img.onload = (e) => {        
        resolve(img);
        document.body.removeChild(img); 
    }; 
    img.onerror = reject;
    img.src = URL.createObjectURL(file); 
    img.style.display = "none"; 
    document.body.appendChild(img); 

}); 

const Base64ToObjectUrl = (b64Data, contentType = 'application/pdf', sliceSize = 512) => {

    if (!b64Data) { NotifyToast("error", "Invalid PDF data", "Cannot convert Base64 string to Object URL."); return; }

    if (b64Data.includes("data:application/pdf;base64")) {
        b64Data = b64Data.replace("data:application/pdf;base64,", "");
    }

    const byteCharacters = atob(b64Data);
    const byteArrays = [];

    for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
        const slice = byteCharacters.slice(offset, offset + sliceSize);

        const byteNumbers = new Array(slice.length);
        for (let i = 0; i < slice.length; i++) {
            byteNumbers[i] = slice.charCodeAt(i);
        }

        const byteArray = new Uint8Array(byteNumbers);
        byteArrays.push(byteArray);
    }

    const blob = new Blob(byteArrays, { type: contentType });
    return URL.createObjectURL(blob); 
}


const DataUrlToFile = (dataUrl, filename) => {

    if (!dataUrl) { NotifyToast("error", "Invalid file data", "Cannot convert Data URL to File."); return; }

    if (dataUrl.includes("data:application/pdf;base64")) {
        dataUrl = dataUrl.replace("data:application/pdf;base64,", "");
    }

    let arr = dataUrl.split(","), mime = arr[0].match(/:(.*?);/)[1],
        bstr = atob(arr[1]), n = bstr.length, u8arr = new Uint8Array(n);

    while (n--) { u8arr[n] = bstr.charCodeAt(n); }

    return new File([u8arr], filename, { type: mime });

}

/*
 * File-name helpers (single source of truth for PDF names).
 * Records may store a name with or without ".pdf" (uploads keep ".pdf"; camera/image
 * imports and older renames did not), so everything that shows or saves a name goes
 * through these helpers.
 */
const PdfName = {
    // "Lease.pdf" -> "Lease"; leaves names without the extension unchanged.
    Base(name) {
        return String(name == null ? "" : name).trim().replace(/\.pdf$/i, "").trim();
    },

    // Cleans user-entered text: strips paths/invalid filename characters and control
    // characters, collapses whitespace, and removes trailing dots/spaces.
    Clean(input) {
        let n = String(input == null ? "" : input);
        n = n.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_");
        n = n.replace(/\s+/g, " ").trim();
        n = n.replace(/\.pdf$/i, "");          // extension is added back by WithExtension
        n = n.replace(/[.\s]+$/g, "").trim();
        return n;
    },

    // Returns a safe download/zip-entry name that always ends in ".pdf".
    WithExtension(name, fallback = "Document") {
        let base = PdfName.Base(name).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_").replace(/[.\s]+$/g, "").trim();
        if (!base) base = fallback;
        return base + ".pdf";
    }
};


function NotifyToast(kind, title, detail, opts) {
    if (window.Toast && typeof window.Toast.show === "function") {
        window.Toast.show(kind, title, detail, opts);
    } else {
        console.log("[" + kind + "] " + title + (detail ? " — " + detail : ""));
    }
}
