

/******************************** Begin Event Listeners ************************************************************/

PageUI.BtnReorder.addEventListener("click", PageUI.BtnReorder_Click); 

PageUI.BtnShowExplorer.addEventListener("click", Animations.ShowMobileFileExp);

PageUI.BtnPnlFlasher.addEventListener("click", Animations.ShowSidePanel);

//PageUI.BtnFlasher.addEventListener("click", Animations.ShowButtonsWrap);

PageUI.BtnFlasher.addEventListener("click", Animations.ToggleButtonsWrap);

PageUI.BtnRename.addEventListener("click", PageUI.BtnRename_Click);

PageUI.BtnDelete.addEventListener("click", PageUI.BtnDelete_Click);

PageUI.BtnSelectAll.addEventListener("click", PageUI.SelectAllDocuments);

PageUI.BtnRefresh.addEventListener("click", PageUI.RefreshPage);

PageUI.BtnRotate.addEventListener("click", PageUI.BtnRotate_Click);

PageUI.BtnSplit.addEventListener("click", PageUI.ShowSplitForm);

PageUI.BtnMerge.addEventListener("click", PageUI.BtnMerge_Click);

PageUI.BtnViewErrors.addEventListener("click", PageUI.BtnViewErrors_Click);

PageUI.BtnSave.addEventListener("click", (e) => {
    PDFMaster.Download(PageUI.FileUrl, PageUI.ActiveFileName);
});

PageUI.BtnSaveAll.addEventListener("click", PageUI.BtnSaveAll_Click);

PageUI.UploadControl.addEventListener("change", (evt) => {
    PageUI.FileSelect_Change(evt.target.files);
});

PageUI.BtnUpload.addEventListener("click", (evt) => {
    PageUI.UploadControl.click();
});

PageUI.FileExplorer.addEventListener("selectstart", (e) => {
    e.preventDefault();
    if (window.getSelection) { window.getSelection().removeAllRanges(); }
    else if (document.selection) { document.selection.empty(); }
});

PageUI.BtnCancelProtect.addEventListener("click", PageUI.HideProtectorForm);

PageUI.BtnProtect.addEventListener("click", PageUI.BtnProtect_Click);

PageUI.BtnShowProtect.addEventListener("click", PageUI.ShowProtectorForm);

PageUI.BtnBurstPages.addEventListener("click", PageUI.Split_BurstPages);

PageUI.BtnEvenPages.addEventListener("click", PageUI.Split_EvenPages);

PageUI.BtnOddPages.addEventListener("click", PageUI.Split_OddPages);

PageUI.BtnPrint.addEventListener("click", PageUI.BtnPrint_Click);

PageUI.BtnCancelSplit.addEventListener("click", PageUI.HideSplitForm);

PageUI.BtnSplit2.addEventListener("click", PageUI.BtnSplitPdf_Click);

PageUI.FileExplorer.addEventListener("dragover", PageUI.Drag_Over);

PageUI.FileExplorer.addEventListener("drop", PageUI.Drag_Drop);

PageUI.BtnInstallApp.addEventListener("click", PageUI.RequestInstall); 

//PageUI.FileExplorerContainer.addEventListener("resize", (e) => {
//    console.log(e);
//});

PageUI.FileExplorerContainer.addEventListener("scroll", (e) => {

    //console.log("scrolling " + PageUI.FileExplorerContainer.scrollTop); 
    //console.log("scrolling " + PageUI.FileExplorerContainer.scrollLeft);     

    PageUI.ButtonsWrap.style.opacity = "0.4";

    setTimeout(() => {
        PageUI.ButtonsWrap.style.opacity = "1";
    }, 200);
});


/*********************************** Begin Submenu Event Listeners ******************************************/

let submenus = document.querySelectorAll(".has_submenu");
let nav = document.querySelector("nav");
let navLinks = nav.querySelectorAll("a");

submenus.forEach((menu) => {
    menu.addEventListener("click", PageUI.MenuUI.ShowSubMenu);
    menu.addEventListener("mouseleave", PageUI.MenuUI.HideSubMenu);
});

navLinks.forEach((link) => {
    if (link.href) {
        link.addEventListener("click", PageUI.LoadLocalResource);
    }
});


/********************************** Begin window event listeners *********************************************/

//window.addEventListener("deviceorientation", (e) => {
//    console.log("orientation changing");
//    console.log(e);
//    console.log(this);
//    //let height = (window.innerHeight - PageUI.NavBar.offsetHeight) + "px";
//    //PageUI.PdfWrap.style.height = height;
//    //PageUI.FileExplorerContainer.style.height = height;
//});

//window.addEventListener("devicemotion", (e) => {
//    console.log("motion detected");
//    //console.log(e);
//    //console.log(this);
//});

window.addEventListener("resize", (e) => {

    //PageUI.ButtonsWrap; 

    Animations.CenterElementHorizontal(PageUI.BtnFlasher); //center the flasher button
    //Animations.CenterElementVertical(PageUI.BtnShowExplorer); //center the show explorer button
    Animations.ForceElementToBottom(PageUI.ButtonsWrap); //force the flasher button to the bottom of the screen
}); 

window.addEventListener("resize", (e) => {
    let height = (window.innerHeight - PageUI.NavBar.offsetHeight) + "px";
    PageUI.PdfWrap.style.height = height;
    PageUI.FileExplorerContainer.style.height = height;
});

window.addEventListener("load", (e) => {

    let height = (window.innerHeight - PageUI.NavBar.offsetHeight) + "px";
    PageUI.PdfWrap.style.height = height;
    PageUI.FileExplorerContainer.style.height = height;

    PageUI.LoadingPanel.style.display = "block";

    // Local browser id only (there is no server session any more).
    PageUI.SessionId = window.sessionStorage.getItem("SessionId") || crypto.randomUUID();
    window.sessionStorage.setItem("SessionId", PageUI.SessionId);

    Animations.CenterElementHorizontal(PageUI.BtnFlasher); //center the flasher button
    Animations.CenterElementVertical(PageUI.BtnShowExplorer); //center the show explorer button
    //Animations.CenterElementHorizontal(PageUI.ButtonsWrap);

    

    //Camera.SetUpCamera(); 


    setTimeout(() => {

        PageUI.PageUI_Load(); //moved this down here to give time for the PDFMaster class to connect to IndexDB. 

        PageUI.HideLoadingPanel();

        Animations.ScrollBtnWrapRight();

        setTimeout(() => {

            Animations.SidePanelHeight = PageUI.SidePanel.offsetHeight;
            Animations.HideButtonsWrap();

        }, 1000);

    }, 200);


});


