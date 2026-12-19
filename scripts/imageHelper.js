// Converts images to PDF 100% in the browser (pdf-lib)

var ImageHelper = {

    Upload_Click: async () => {
        try {
            let fileSelector = document.createElement("input");
            fileSelector.setAttribute("type", "file");
            fileSelector.setAttribute("accept", "image/*");
            fileSelector.id = "temp_fileSelector";
            fileSelector.style.display = "none";
            document.body.appendChild(fileSelector);

            fileSelector.addEventListener("change", ImageHelper.ConvertToPdf);
            fileSelector.click();
        }
        catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "Image upload failed", String(error));
        }
    },

    ConvertToPdf: async (e) => {
        try {
            const file = e.target.files && e.target.files[0];
            if (!file) {
                if (e.target.parentNode) e.target.parentNode.removeChild(e.target);
                return;
            }

            PageUI.ShowLoadingPanel("Converting image to PDF…");
            const pdfHelper = new PdfLibHelper();
            const pdf = await pdfHelper.ImageToPdf(file);

            if (!pdf) throw new Error("PDF not created from image.");

            const dotIdx = file.name.lastIndexOf(".");
            const base = dotIdx > 0 ? file.name.substring(0, dotIdx) : file.name;
            pdf.Name = PdfName.WithExtension(base, "Image_Document");
            pdf.SessionId = PageUI.SessionId;

            const carrier = new PdfCarrier();
            carrier.HasError = false;
            carrier.Action = "Convert Image to PDF";
            carrier.Result = "success";
            carrier.PdfList.push(pdf);

            await PageUI.Load_PdfCarrier(carrier);
            NotifyToast("success", "Image converted to PDF", pdf.Name);

            if (e.target.parentNode) e.target.parentNode.removeChild(e.target);
        }
        catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Image conversion failed", "Could not convert this image to PDF. Try a JPG or PNG file.");
        }
    }
};
