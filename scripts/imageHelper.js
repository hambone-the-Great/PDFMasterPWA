//JS file to convert images to PDF in the browser (pdf-lib)



var ImageHelper = {

    Upload_Click: async (e) => {

        try {
            let fileSelector = document.createElement("input");
            fileSelector.setAttribute("type", "file");
            fileSelector.setAttribute("accept", "image/*");
            fileSelector.id = "temp_fileSelector"
            fileSelector.style.display = "none";
            document.body.appendChild(fileSelector);

            fileSelector.addEventListener("change", ImageHelper.ConvertToPdf); 

            fileSelector.click();            

            Animations.HideSidePanel();
        }
        catch (error) {
            PDFMaster.LogError(error);
            alert(error); 
        }

    }, 

    ConvertToPdf: async (e) => {

        try {
            let pdfHelper = new PdfLibHelper();

            let file = e.target.files[0];

            let pdf = await pdfHelper.ImageToPdf(file);

            if (!pdf) throw new Error("PDF not created from image.");

            pdf.Name = file.name.substring(0, file.name.lastIndexOf("."));

            pdf.SessionId = PageUI.SessionId;

            let carrier = new PdfCarrier();
            carrier.HasError = false;
            carrier.Action = "Convert Image to PDF";
            carrier.Result = "success";
            carrier.PdfList.push(pdf);

            PageUI.Load_PdfCarrier(carrier);

            document.body.removeChild(e.target); 

        }
        catch (error) {
            PDFMaster.LogError(error);
            /*alert(error);*/
            alert("Sorry, this image could not be converted to a PDF. Please try a JPG image.");
        }

    }, 

};


document.querySelector("#btnUploadImage").addEventListener("click", ImageHelper.Upload_Click); 