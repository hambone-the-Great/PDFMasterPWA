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

    // Shared conversion used by Image -> PDF and by dropped/pasted image files.
    ConvertFileToPdf: async (file) => {
        const pdfHelper = new PdfLibHelper();
        const pdf = await pdfHelper.ImageToPdf(file);
        if (!pdf) return null;
        const name = file.name || "";
        const dotIdx = name.lastIndexOf(".");
        const base = dotIdx > 0 ? name.substring(0, dotIdx) : name;
        pdf.Name = PdfName.WithExtension(base, "Image_Document");
        pdf.SessionId = PageUI.SessionId;
        return pdf;
    },

    IsImageFile: (file) => {
        if (!file) return false;
        if (/^image\//i.test(file.type || "")) return true;
        // file.type can be empty for some sources; fall back to the extension.
        return !file.type && /\.(jpe?g|jfif|png|webp|gif|bmp|avif|svg|ico|heic|heif)$/i.test(file.name || "");
    },

    ConvertToPdf: async (e) => {
        try {
            const file = e.target.files && e.target.files[0];
            if (!file) {
                if (e.target.parentNode) e.target.parentNode.removeChild(e.target);
                return;
            }

            PageUI.ShowLoadingPanel("Converting image to PDF…");
            const pdf = await ImageHelper.ConvertFileToPdf(file);

            if (!pdf) throw new Error("PDF not created from image.");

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
            NotifyToast("error", "Image conversion failed", "Could not convert this image to PDF. The file may be damaged or in a format this browser cannot open.");
        }
    }
};
