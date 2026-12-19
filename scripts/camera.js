/***********************************************
 *  PDF Master PWA
 *  camera.js
 *  Marcus Schuff dba Schuff Software Company
 ***********************************************/

"use strict";

(function () {

    var Camera = new Cam(); //create a new instance of the camera class

    Camera.Video.addEventListener("canplay", Video_Playing);
    Camera.BtnOpenCam.addEventListener("click", BtnOpenCam_Click);
    Camera.BtnCancelScan.addEventListener("click", BtnCancelScan_Click);
    Camera.BtnCapture.addEventListener("click", BtnCapture_Click);
    Camera.BtnRetake.addEventListener("click", BtnRetake_Click);
    Camera.BtnFlash.addEventListener("click", BtnFlash_Click);
    Camera.BtnSaveImg.addEventListener("click", BtnSaveImg_Click);    
    /*Camera.BtnZoomIn.addEventListener("click", BtnZoomIn_Click);*/

    function Video_Playing() {
        console.log("Video stream from camera is playing"); 
    }

    function BtnOpenCam_Click() {
        Animations.HideSidePanel();
        Camera.CameraContainer.style.display = "block";
        Camera.GetMediaStream();
        Animations.CenterElementHorizontal(document.querySelector(".cameraBtnWrapper"));
    }

    function BtnZoomIn_Click(e) {

        console.log(e); 
        console.log(this); 

        Camera.ZoomIn(); 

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

        Animations.CenterElementHorizontal(Camera.ImageButtons);
    }

    function BtnRetake_Click() {

        Camera.CameraPanel.style.display = "block";
        Camera.PhotoContainer.style.display = "none";
        Camera.GetMediaStream();
    }

    function BtnFlash_Click() {

        if (Camera.BtnFlash.classList.contains("flashOn")) {

            let track = Camera.Stream.getVideoTracks()[0];
            track.applyConstraints({ advanced: [{ torch: false }] }).then().catch((error) => {
                LogError(error);
            });

            Camera.BtnFlash.classList.remove("flashOn");
            Camera.BtnFlash.classList.add("flashOff");
        }
        else {

            let track = Camera.Stream.getVideoTracks()[0];
            track.applyConstraints({ advanced: [{ torch: true }] }).then().catch((error) => {
                LogError(error);
            });

            Camera.BtnFlash.classList.remove("flashOff");
            Camera.BtnFlash.classList.add("flashOn");
        }
    }



    async function BtnSaveImg_Click() {

        try {

            PageUI.LoadingPanel.style.display = "block";

            let carrier = await Camera.SaveImage(PageUI.SessionId);

            if (carrier) {
                Camera.CameraContainer.style.display = "none";
                PageUI.CheckPdfCarrier_ThenLoad(carrier);
            }

            //if (carrier.HasError) {
            //    alert(carrier.ErrorMsg);
            //    return;
            //}

            //if (carrier.Result === "success") {

            //    Camera.CameraContainer.style.display = "none";

            //    PageUI.PdfViewer.style.display = "block";

            //    PageUI.LogoWrap.style.display = "none";

            //    PageUI.LoadingPanel.style.display = "none";

            //    PageUI.IframeWrap.style.display = "none";

            //    PageUI.Load_PdfCarrier(carrier);
            //}
        }
        catch (error) {
            PDFMaster.LogError(error);
            console.log(error); 
            //alert(error);
        }
    }
})(); 