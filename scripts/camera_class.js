/***********************************************
 *  PDF Master PWA
 *  camera_class.js
 *  Marcus Schuff dba Schuff Software Company
 ***********************************************/

"use strict";


class Cam {

    #maxWidth = 2550; 
    #maxHeight = 3300;
    #width = window.innerWidth;
    #height = window.innerHeight;  
    #base64Img = null; 
    #settings = null;     
    #streaming = false; 
    #stream = null;     
    #constraints = null; 
    #capabilities = null; 
    
    get MaxWidth() { return this.#maxWidth; }
    get MaxHeight() { return this.#maxHeight; }

    get Width() { return this.#width; }
    set Width(v) { this.#width = v; }

    get Height() { return this.#height; }
    set Height(v) { this.#height = v; }

    get AspectRatio() { return this.#maxWidth / this.#maxHeight; }

    get Settings() { return this.#settings }
    set Settings(v) { this.#settings = v; }

    get Constraints() { return this.#constraints; }
    set Constraints(v) { this.#constraints = v; }

    get Capabilities() { return this.#capabilities; }
    set Capabilities(v) { this.#capabilities = v; }

    get Streaming() { return this.#streaming; }
    set Streaming(v) { this.#streaming = v; }

    get Stream() { return this.#stream; }
    set Stream(v) { this.#stream = v; }

    get Base64Img() { return this.#base64Img; }
    set Base64Img(v) { this.#base64Img = v; }


    get Video() { return document.querySelector("#vidCam"); }
    get Canvas() { return document.querySelector("#canvas"); }
    get Photo() { return document.querySelector("#imgPreview"); }
    get PhotoContainer() { return document.querySelector("#pnlImageDisplay"); }
    get CameraContainer() { return document.querySelector("#cameraWrap"); }
    get CameraPanel() { return document.querySelector("#pnlCamera"); }
    get BtnCapture() { return document.querySelector("#btnCapture"); }
    get BtnOpenCam() { return document.querySelector("#btnOpenCamera"); }
    get BtnCancelScan() { return document.querySelector("#btnCancelScan"); }
    get BtnRetake() { return document.querySelector("#btnRetake"); }
    get BtnSaveImg() { return document.querySelector("#btnSaveImg"); }
    get ImageButtons() { return document.querySelector("#imgBtns"); }
    get BtnFlash() { return document.querySelector("#btnFlash"); }
    get BtnZoomIn() { return document.querySelector("#btnZoomIn"); }
    get BtnZoomOut() { return document.querySelector("#btnZoomOut"); }

    constructor() {

        this.ClearPhoto(); 
    }

    ClearPhoto() {
        const context = this.Canvas.getContext("2d");
        context.fillStyle = "#AAA";
        context.fillRect(0, 0, this.Canvas.width, this.Canvas.height);

        const data = this.Canvas.toDataURL("image/png");
        this.Photo.setAttribute("src", data);

        this.PhotoContainer.style.display = "none";   
    }

    async SaveImage(sessionId) {

        try {            

            let pdfHelper = new PdfLibHelper(); 

            let file = DataUrlToFile(this.Base64Img, "Scanned_Document.png"); 

            let pdf = await pdfHelper.ImageToPdf(file);

            if (!pdf) throw new Error("PDF not created from picture.");

            pdf.Name = PdfName.WithExtension("Scanned_Document");

            pdf.SessionId = PageUI.SessionId;

            let carrier = new PdfCarrier();
            carrier.HasError = false;
            carrier.Action = "Convert Image to PDF";
            carrier.Result = "success";
            carrier.PdfList.push(pdf);            

            return carrier; 

        }
        catch (error) {
            PDFMaster.LogError(error);
            console.log(error);
            NotifyToast("error", "Scan failed", "Sorry, this picture could not be converted to a PDF.");
            return null;
        }
    }

    async GetMediaStream() {

        let track;

        try {

            //this.Constraints = {
            //    audio: false,
            //    video: true
            //};

            this.Constraints = {
                audio: false,
                video: {
                    facingMode: { ideal: "environment" },
                    //width: { min: _width, ideal: _width, max: this.MaxWidth },
                    //height: { min: _height, ideal: _height, max: this.MaxHeight }
                    //aspectRatio: { exact: this.AspectRatio }
                }
            };
           
            this.Stream = await navigator.mediaDevices.getUserMedia(this.Constraints);

            track = this.Stream.getVideoTracks()[0];


        }
        catch (error) {            
            if ("OverconstrainedError" in error) {

                this.Constraints = {
                    audio: false,
                    video: {
                        facingMode: { ideal: "environment" },
                        aspectRatio: { exact: this.AspectRatio }
                    }
                };

                this.Stream = await navigator.mediaDevices.getUserMedia(this.Constraints);

                track = this.Stream.getVideoTracks()[0];
            }
            else {
                PDFMaster.LogError(error);
                console.log(error); 
                //alert(error); 
            }
        }

        if (!track) { NotifyToast("error", "Camera unavailable", "Could not access the camera on this device."); return; }
        if (track.getCapabilities) {
            this.Capabilities = track.getCapabilities();
        }

        if (track.getSettings) {
            this.Settings = track.getSettings();
        }

        
        this.Video.srcObject = this.Stream;
        this.Video.play();            
        this.Streaming = true;

        if (document.fullscreenElement) {
            await document.exitFullscreen(); 
        }
        
    }

    Take_Picutre() {

        if (this.Streaming) {

            const context = this.Canvas.getContext("2d");

            this.Canvas.width = this.Video.videoWidth; 
            this.Canvas.height = this.Video.videoHeight; 

            this.Photo.style.width = this.Video.videoWidth + "px";
            this.Photo.style.height = this.Video.videoHeight + "px";

            /*context.drawImage(this.Video, 0, 0, this.Width, this.Height);*/
            context.drawImage(this.Video, 0, 0, this.Video.videoWidth, this.Video.videoHeight);
            
            const data = this.Canvas.toDataURL("image/png");

            this.Photo.src = data;
            this.Base64Img = data;

            //Animations.CenterElement(this.Photo); 

            this.Close_Stream(); 
            //exitFullscreen();
            //window.exitFullscreen();
            //document.exitFullscreen(); 

        }
        else {
            this.Clear_Photo();
        }

    }

    Close_Stream() {

        if (!this.Stream) return;
        this.Stream.getTracks().forEach((track) => {
            track.enabled = false;
            track.stop();
        });

        this.Video.srcObject = null;
        this.Streaming = false;

    }

    async ZoomIn() {
        if (!this.Streaming) return; 

        if (!("zoom" in this.Capabilities)) return; 

        console.log(this.Settings.zoom); 

        console.log(this.Capabilities.zoom.min); 
        console.log(this.Capabilities.zoom.max);
        console.log(this.Capabilities.zoom.step);               

        let z = this.Settings.zoom + this.Capabilities.zoom.step;
        let response = await this.Stream.getTracks()[0].applyConstraints({ advanced: [{ zoom: z }] });

        console.log(response); 
    }

} 
