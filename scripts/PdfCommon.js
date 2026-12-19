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
            alert("ERROR! " + error);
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

    if (!b64Data) { alert("Cannot convert Base64 string to Object URL. The Base64 string is null."); return; }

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

    if (!dataUrl) { alert("Cannot convert Data URL to File. The Data URL is null."); return; }

    if (dataUrl.includes("data:application/pdf;base64")) {
        dataUrl = dataUrl.replace("data:application/pdf;base64,", "");
    }

    let arr = dataUrl.split(","), mime = arr[0].match(/:(.*?);/)[1],
        bstr = atob(arr[1]), n = bstr.length, u8arr = new Uint8Array(n);

    while (n--) { u8arr[n] = bstr.charCodeAt(n); }

    return new File([u8arr], filename, { type: mime });

}