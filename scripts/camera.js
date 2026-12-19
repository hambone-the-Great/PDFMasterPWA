/***********************************************
 *  PDF Master PWA
 *  camera.js
 *  Marcus Schuff dba Schuff Software Company
 ***********************************************/

"use strict";

(function () {
    var Camera = new Cam();

    if (Camera.Video) Camera.Video.addEventListener("canplay", Video_Playing);
    if (Camera.BtnOpenCam) Camera.BtnOpenCam.addEventListener("click", BtnOpenCam_Click);
    const emptyScanBtn = document.querySelector("#btnEmptyScan");
    if (emptyScanBtn) emptyScanBtn.addEventListener("click", BtnOpenCam_Click);
    if (Camera.BtnCancelScan) Camera.BtnCancelScan.addEventListener("click", BtnCancelScan_Click);
    if (Camera.BtnCapture) Camera.BtnCapture.addEventListener("click", BtnCapture_Click);
    if (Camera.BtnRetake) Camera.BtnRetake.addEventListener("click", BtnRetake_Click);
    if (Camera.BtnFlash) Camera.BtnFlash.addEventListener("click", BtnFlash_Click);
    if (Camera.BtnSaveImg) Camera.BtnSaveImg.addEventListener("click", BtnSaveImg_Click);

    function Video_Playing() {
        console.log("Video stream from camera is playing");
    }

    function BtnOpenCam_Click() {
        Camera.CameraContainer.style.display = "flex";
        Camera.CameraPanel.style.display = "block";
        Camera.PhotoContainer.style.display = "none";
        Camera.GetMediaStream();
    }

    function BtnCancelScan_Click() {
        Camera.CameraContainer.style.display = "none";
        Camera.PhotoContainer.style.display = "none";
        Camera.Close_Stream();
    }

    function BtnCapture_Click() {
        Camera.Take_Picutre();
        Camera.CameraPanel.style.display = "none";
        Camera.PhotoContainer.style.display = "block";
    }

    function BtnRetake_Click() {
        Camera.CameraPanel.style.display = "block";
        Camera.PhotoContainer.style.display = "none";
        Camera.GetMediaStream();
    }

    function BtnFlash_Click() {
        if (!Camera.Stream) return;
        let track = Camera.Stream.getVideoTracks()[0];
        if (!track) return;
        const turningOff = Camera.BtnFlash.classList.contains("flashOn");
        track.applyConstraints({ advanced: [{ torch: !turningOff }] }).catch((error) => {
            PDFMaster.LogError(error);
        });
        Camera.BtnFlash.classList.toggle("flashOn", !turningOff);
        Camera.BtnFlash.classList.toggle("flashOff", turningOff);
    }

    async function BtnSaveImg_Click() {
        try {
            PageUI.ShowLoadingPanel("Saving scan as PDF…");
            let carrier = await Camera.SaveImage(PageUI.SessionId);
            if (carrier) {
                Camera.CameraContainer.style.display = "none";
                await PageUI.CheckPdfCarrier_ThenLoad(carrier);
                NotifyToast("success", "Scan saved as PDF", carrier.PdfList[0] ? carrier.PdfList[0].Name : "");
            } else {
                PageUI.HideLoadingPanel();
            }
        }
        catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Scan failed", String(error));
        }
    }
})();
