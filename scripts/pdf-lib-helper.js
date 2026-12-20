/***********************************************
 *  PDF Master PWA
 *  pdf-lib-helper.js  (A javascript class to interact with the pdf-lib library).
 *  Marcus Schuff dba Schuff Software Company
 * 
 ***********************************************/

/* pdf-lib-helper.js */


class PdfLibHelper {
        
    constructor() {

        if (!window.PDFLib) {
            console.log("PDFLib is not available.");
            throw new Error("PDFLib is not available.");
        }

        //console.log("Starting new instance of PdfLibHelper"); 
    }

    async RotatePdf(_pdf) {

        const pdfSrc = _pdf.Base64Url ? _pdf.Base64Url : _pdf.RelativePath;
        const target = await fetch(pdfSrc).then(res => res.arrayBuffer());
        const pdfDoc = await PDFLib.PDFDocument.load(target);
        
        //rotate all the pages of the pdf document
        const pages = pdfDoc.getPages();

        for (let i = 0; i < pages.length; i++) {
            let rotation = pages[i].getRotation().angle;
            pages[i].setRotation(PDFLib.degrees(rotation + 90));
        }

        //const pdfBytes = await pdfDoc.save();

        ////return the pdf data as a url
        //const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        //const url = await ReadFile(blob);
        ////return url;

        const url = await pdfDoc.saveAsBase64({ dataUri: true }); 

        let pdf = new PDF();
        pdf.UUID = crypto.randomUUID();
        pdf.SessionId = _pdf.SessionId;
        pdf.Name = PdfName.Base(_pdf.Name) + "_Rotated.pdf";
        pdf.Base64Url = url;
        pdf.BlobUrl = Base64ToObjectUrl(url);
        pdf.PageCount = pdfDoc.getPageCount(); 
        pdf.Base64Size = pdf.Base64Url.length;
        

        return pdf;                   
    }

    async MergePdf(pdfList) {

        const newPdfDoc = await PDFLib.PDFDocument.create();

        for (let i = 0; i < pdfList.length; i++) {

            const target = await fetch(pdfList[i].Base64Url).then(res => res.arrayBuffer());
            const pdfDoc = await PDFLib.PDFDocument.load(target);
            const pages = await newPdfDoc.copyPages(pdfDoc, pdfDoc.getPageIndices());
            /*pages.forEach((page) => newPdfDoc.addPage(page));*/

            for (let j = 0; j < pages.length; j++) {
                newPdfDoc.addPage(pages[j]);
            }

        }

        //const pdfBytes = await newPdfDoc.save();

        ////return the pdf data as a url
        //const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        //const url = await ReadFile(blob);
        /*return url;*/

        const url = await newPdfDoc.saveAsBase64({ dataUri: true }); 

        let pdf = new PDF(); 
        pdf.UUID = crypto.randomUUID(); 
        pdf.SessionId = pdfList[0].SessionId;        
        pdf.Name = PdfName.Base(pdfList[0].Name) + "_MERGED.pdf";        
        pdf.Base64Url = url;
        pdf.BlobUrl = Base64ToObjectUrl(url); 
        pdf.PageCount = newPdfDoc.getPageCount(); //await this.GetPageCount(pdf.BlobUrl);        
        pdf.Base64Size = pdf.Base64Url.length;         

        return pdf;

    }

    async SplitPdf(_pdf, splitPages) {

        const pdfSrc = _pdf.Base64Url;
        const target = await fetch(pdfSrc).then(res => res.arrayBuffer());
        const pdfDocSource = await PDFLib.PDFDocument.load(target);        
        //const pagesSource = await pdfDocSource.getPages();
        const docsList = splitPages.replaceAll(" ", "").split(","); 
         

        let pdfList = [];        
        let pagesList = [];
        /*let docArray = [];*/

        for (let i = 0; i < docsList.length; i++) {

            let pgs = docsList[i].split("-");

            let firstPage = pgs[0]; 
            let lastPage = pgs[1] > 1 ? pgs[1] : firstPage; 

            for (let j = firstPage; j <= lastPage; j++) {
                pagesList.push(j - 1); //pages are zero indexed.      
            }

            const pdfDoc = await PDFLib.PDFDocument.create();

            const newPdfName = PdfName.Base(_pdf.Name) + "_SPLIT_" + firstPage + ".pdf"; 

            pdfDoc.setTitle(newPdfName);

            const pages = await pdfDoc.copyPages(pdfDocSource, pagesList);

            pages.forEach((page) => pdfDoc.addPage(page));

            //const pdfBytes = await pdfDoc.save();
            //const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            //const url = await ReadFile(blob);

            const url = await pdfDoc.saveAsBase64({ dataUri: true });             

            let pdf = new PDF();
            pdf.UUID = crypto.randomUUID();
            pdf.Name = newPdfName
            pdf.PageCount = pdfDoc.getPageCount(); //await this.GetPageCount(url);
            pdf.SessionId = _pdf.SessionId;
            pdf.Base64Url = url;
            pdf.BlobUrl = Base64ToObjectUrl(pdf.Base64Url);
            pdf.Uploaded = false;
            pdf.Base64Size = pdf.Base64Url.length;
            pdf.FileSize = 0;                              

            pdfList.push(pdf);

            pagesList = [];
        }               

        return pdfList;

    }

    /*
     * Converts any image the browser can decode into a one-page Letter PDF, 100% locally.
     * pdf-lib can only embed JPEG and PNG, so the real file type is detected from the
     * file's magic bytes (not the extension or file.type, which can be missing or wrong).
     * JPEG/PNG are embedded directly; WebP, GIF, BMP, AVIF, etc. (and JPEGs/PNGs that
     * pdf-lib rejects, e.g. CMYK or 16-bit) are re-encoded in the browser with <canvas>.
     */
    static DetectImageKind(bytes) {
        const b = bytes;
        if (b.length >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return "jpeg";
        if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return "png";
        if (b.length >= 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
        if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4D) return "bmp";
        if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
            b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
        return "other";
    }

    // Decodes an image with the browser and returns PNG bytes (plus pixel size).
    static async ImageToPngBytes(imageFile) {
        let source = null;
        let objectUrl = null;
        try {
            if (typeof createImageBitmap === "function") {
                try {
                    // "from-image" applies EXIF orientation so phone photos are not sideways.
                    source = await createImageBitmap(imageFile, { imageOrientation: "from-image" });
                } catch (e) {
                    try { source = await createImageBitmap(imageFile); } catch (e2) { source = null; }
                }
            }
            if (!source) {
                objectUrl = URL.createObjectURL(imageFile);
                const img = new Image();
                img.src = objectUrl;
                await img.decode();
                source = img;
            }

            const width = source.naturalWidth || source.width;
            const height = source.naturalHeight || source.height;
            if (!width || !height) throw new Error("Image has no size.");

            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(source, 0, 0, width, height);

            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
            if (!blob) throw new Error("Could not encode image as PNG.");
            return new Uint8Array(await blob.arrayBuffer());
        }
        finally {
            if (source && typeof source.close === "function") source.close();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        }
    }

    async ImageToPdf(imageFile) {

        try {
            if (!imageFile) throw new Error("No image file provided.");

            const bytes = new Uint8Array(await imageFile.arrayBuffer());
            const kind = PdfLibHelper.DetectImageKind(bytes);

            const pdfDoc = await PDFLib.PDFDocument.create();
            let image = null;

            if (kind === "jpeg" || kind === "png") {
                try {
                    image = kind === "jpeg" ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);
                }
                catch (embedError) {
                    // Unusual JPEG/PNG variants (CMYK JPEG, 16-bit PNG, ...) - let the browser decode it.
                    console.log("Direct embed failed, using canvas fallback:", embedError);
                    image = null;
                }
            }

            if (!image) {
                const pngBytes = await PdfLibHelper.ImageToPngBytes(imageFile);
                image = await pdfDoc.embedPng(pngBytes);
            }

            const page = pdfDoc.addPage(PDFLib.PageSizes.Letter);
            const pgSize = page.getSize();
            const margin = 18; // 0.25 inch

            // Fit inside the page (keeping aspect ratio); never enlarge small images.
            const scale = Math.min(1,
                (pgSize.width - margin * 2) / image.width,
                (pgSize.height - margin * 2) / image.height);

            const imgWidth = image.width * scale;
            const imgHeight = image.height * scale;

            page.drawImage(image, {
                x: (pgSize.width - imgWidth) / 2,
                y: (pgSize.height - imgHeight) / 2,
                width: imgWidth,
                height: imgHeight,
            });

            const url = await pdfDoc.saveAsBase64({ dataUri: true });

            let pdf = new PDF();
            pdf.UUID = crypto.randomUUID();
            pdf.Base64Url = url;
            pdf.BlobUrl = Base64ToObjectUrl(url);
            pdf.PageCount = pdfDoc.getPageCount();
            pdf.Base64Size = pdf.Base64Url.length;

            return pdf;

        }
        catch (error) {            
            PDFMaster.LogError(error);
            console.log(error);             
            return null; 
        }

    }

    //async GetPageCount(pdfSrc) {
    //    try {
    //        const target = await fetch(pdfSrc).then(res => res.arrayBuffer());
    //        const pdfDoc = await PDFLib.PDFDocument.load(target, {ignoreEncryption: true});
    //        return pdfDoc.getPageCount();
    //    }
    //    catch (error) {
    //        PDFMaster.LogError(error);
    //        console.log("%c" + error, "color:yellow; background:darkred; size:3em");
    //    }
    //}
}

