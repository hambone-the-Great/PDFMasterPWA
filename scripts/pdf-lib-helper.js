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
        pdf.Name = _pdf.Name.replace(".pdf", "") + "_Rotated.pdf";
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
        pdf.Name = pdfList[0].Name.replace(".pdf", "") + "_MERGED.pdf";        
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

            const newPdfName = _pdf.Name.replace(".pdf", "") + "_SPLIT_" + firstPage + ".pdf"; 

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

    async ImageToPdf(imageFile) {

        try {
            let imgWidth = 0;
            let imgHeight = 0;

            const img = await GetImageData(imageFile);

            let base64Url = await ReadFile(imageFile);

            const pdfDoc = await PDFLib.PDFDocument.create();
            const image = await pdfDoc.embedJpg(base64Url);
            const page = pdfDoc.addPage(PDFLib.PageSizes.Letter);

            const pgSize = await page.getSize();

            imgWidth = img.naturalWidth;
            imgHeight = img.naturalWidth;

            if (imgWidth > pgSize.width) {

                let ratio = pgSize.width / img.naturalWidth;
                let resizedImg = image.scale(ratio);
                imgWidth = resizedImg.width;
                imgHeight = resizedImg.height;
            }

            if (imgHeight > pgSize.height) {
                let ratio = pgSize.height / img.naturalHeight;
                let resizedImg = image.scale(ratio);
                imgWidth = resizedImg.width;
                imgHeight = resizedImg.height;
            }

            const startX = (pgSize.width - imgWidth) / 2;
            const startY = (pgSize.height - imgHeight) / 2;
            
            page.drawImage(image, {
                x: startX,
                y: startY,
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

