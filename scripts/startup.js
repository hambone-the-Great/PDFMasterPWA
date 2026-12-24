/***********************************************
 *  PDF Master PWA — Startup & Event Wiring
 ***********************************************/

"use strict";

(function () {
    const $ = (id) => document.getElementById(id);

    // Init theme & sidebar collapse state
    PageUI.GuardUnavailableActions();
    PageUI.InitTheme();
    PageUI.InitSidebarState();

    // Brand home link closes resource iframe
    $("btnBrandHome").addEventListener("click", (e) => {
        e.preventDefault();
        PageUI.CloseResourceIframe();
    });

    // Theme toggle
    $("btnTheme").addEventListener("click", () => PageUI.ToggleTheme());

    // Desktop & Mobile Menu
    $("btnMenu").addEventListener("click", (e) => { e.stopPropagation(); PageUI.ToggleMenu($("btnMenu")); });
    $("btnMenuM").addEventListener("click", (e) => { e.stopPropagation(); PageUI.ToggleMenu($("btnMenuM")); });
    document.addEventListener("click", (e) => {
        if (!e.target.closest(".menu-wrap")) PageUI.CloseMenu();
    });

    // Install triggers
    $("btnInstallApp").addEventListener("click", () => PageUI.RequestInstall());
    $("menuInstallBtn").addEventListener("click", () => PageUI.RequestInstall());

    // Sidebar collapse & mobile drawer
    $("btnCollapseSidebar").addEventListener("click", () => PageUI.ToggleSidebarCollapse());
    $("btnFiles").addEventListener("click", () => PageUI.OpenDrawer());
    $("btnCloseDrawer").addEventListener("click", () => PageUI.CloseDrawer());
    $("drawerBackdrop").addEventListener("click", () => PageUI.CloseDrawer());

    // Swipe-left to close mobile drawer
    let touchStartX = null;
    $("sidebar").addEventListener("touchstart", (e) => {
        if (e.touches && e.touches.length === 1) touchStartX = e.touches[0].clientX;
    }, { passive: true });
    $("sidebar").addEventListener("touchend", (e) => {
        if (touchStartX !== null && e.changedTouches && e.changedTouches.length === 1) {
            if (touchStartX - e.changedTouches[0].clientX > 55) PageUI.CloseDrawer();
        }
        touchStartX = null;
    }, { passive: true });

    // File open triggers
    const openPicker = () => $("fileUploader").click();
    $("btnUpload").addEventListener("click", openPicker);
    $("btnEmptyOpen").addEventListener("click", openPicker);
    $("btnSidebarOpen").addEventListener("click", openPicker);
    $("fileUploader").addEventListener("change", (e) => PageUI.FileSelect_Change(e.target.files));

    // Image to PDF triggers
    $("btnUploadImage").addEventListener("click", () => ImageHelper.Upload_Click());
    $("btnEmptyImage").addEventListener("click", () => ImageHelper.Upload_Click());

    // Document action buttons
    $("btnRename").addEventListener("click", () => PageUI.BtnRename_Click());
    $("btnMarkup").addEventListener("click", () => PageUI.BtnMarkup_Click());
    $("btnRotate").addEventListener("click", () => PageUI.BtnRotate_Click());
    $("btnSplit").addEventListener("click", () => PageUI.ShowSplitForm());
    $("btnMerge").addEventListener("click", () => PageUI.BtnMerge_Click());
    $("btnShowProtect").addEventListener("click", () => PageUI.ShowProtectorForm());
    // Compress (lazy-loads /scripts/compress.js on first use)
    const openCompress = () => PageUI.BtnCompress_Click();
    $("btnCompress").addEventListener("click", openCompress);
    if ($("btnCompressMenu")) $("btnCompressMenu").addEventListener("click", () => { PageUI.CloseMenu(); openCompress(); });
    // PDF to Images (lazy-loads /scripts/pdf-to-images.js on first use)
    const openPdfToImages = () => PageUI.BtnPdfToImages_Click();
    if ($("btnPdfToImages")) $("btnPdfToImages").addEventListener("click", openPdfToImages);
    if ($("btnPdfToImagesMenu")) $("btnPdfToImagesMenu").addEventListener("click", () => { PageUI.CloseMenu(); openPdfToImages(); });
    $("btnSave").addEventListener("click", () => PageUI.BtnSave_Click());
    $("btnSaveAll").addEventListener("click", () => PageUI.BtnSaveAll_Click());
    $("btnDeleteAll").addEventListener("click", () => PageUI.BtnDeleteAll_Click());
    $("btnConfirmDeleteAll").addEventListener("click", () => PageUI.ConfirmDeleteAll());
    $("btnCancelDeleteAll").addEventListener("click", () => PageUI.CloseModal("modalDeleteAll"));
    $("btnCancelDeleteAllX").addEventListener("click", () => PageUI.CloseModal("modalDeleteAll"));
    $("modalDeleteAll").addEventListener("click", (e) => { if (e.target.id === "modalDeleteAll") PageUI.CloseModal("modalDeleteAll"); });
    $("btnPrint").addEventListener("click", () => PageUI.BtnPrint_Click());
    $("btnShare").addEventListener("click", () => PageUI.BtnShare_Click());
    $("chkSelectAll").addEventListener("change", () => PageUI.ToggleSelectAll());

    // Zoom controls
    $("btnZoomOut").addEventListener("click", () => PageUI.SetZoom(PageUI._zoomPct - 10));
    $("btnZoomIn").addEventListener("click", () => PageUI.SetZoom(PageUI._zoomPct + 10));
    $("btnFitWidth").addEventListener("click", () => PageUI.FitWidth());

    // Menu actions
    document.querySelectorAll(".resource-link").forEach((link) => {
        link.addEventListener("click", (e) => PageUI.LoadLocalResource(e));
    });
    $("btnCloseIframe").addEventListener("click", () => PageUI.CloseResourceIframe());
    $("btnShareMenu").addEventListener("click", () => PageUI.Share_Document());
    $("btnViewErrors").addEventListener("click", () => PageUI.BtnViewErrors_Click());
    $("btnDownloadErrorLogMenu").addEventListener("click", () => PageUI.DownloadErrorLog_Click());
    $("btnMenuRefresh").addEventListener("click", () => PageUI.RefreshPage());
    $("btnMenuClearCache").addEventListener("click", () => PageUI.ClearCache());
    $("btnMenuClearData").addEventListener("click", () => PageUI.ClearData());
    $("btnMenuClearAll").addEventListener("click", () => PageUI.ClearAll());

    // Protect Modal
    $("btnCancelProtect").addEventListener("click", () => PageUI.CloseModal("modalProtect"));
    $("btnCancelProtectX").addEventListener("click", () => PageUI.CloseModal("modalProtect"));
    // Protect runs only from the form's submit event (Encrypt & Save is type="submit";
    // Enter in either password field submits the form implicitly). preventDefault() guarantees
    // the form can never navigate / reload or put the passwords into the query string.
    $("frmProtectPdf").addEventListener("submit", (e) => {
        e.preventDefault();
        PageUI.BtnProtect_Click();
    });
    $("txtPassword").addEventListener("input", () => PageUI.UpdatePasswordFeedback());
    $("txtPassword2").addEventListener("input", () => PageUI.UpdatePasswordFeedback());
    $("btnTogglePw1").addEventListener("click", () => PageUI.TogglePasswordVisibility("txtPassword", "btnTogglePw1"));
    $("btnTogglePw2").addEventListener("click", () => PageUI.TogglePasswordVisibility("txtPassword2", "btnTogglePw2"));

    // Split Modal
    $("btnCancelSplit").addEventListener("click", () => PageUI.CloseModal("modalSplit"));
    $("btnCancelSplitX").addEventListener("click", () => PageUI.CloseModal("modalSplit"));
    $("btnBurst").addEventListener("click", () => PageUI.Split_BurstPages());
    $("btnEven").addEventListener("click", () => PageUI.Split_EvenPages());
    $("btnOdd").addEventListener("click", () => PageUI.Split_OddPages());
    $("btnSplitPdf").addEventListener("click", () => PageUI.BtnSplitPdf_Click());
    $("txtSplitPages").addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); PageUI.BtnSplitPdf_Click(); }
    });

    // Rename Modal
    $("btnCancelRename").addEventListener("click", () => PageUI.CloseModal("modalRename"));
    $("btnCancelRenameX").addEventListener("click", () => PageUI.CloseModal("modalRename"));
    $("btnConfirmRename").addEventListener("click", () => PageUI.ConfirmRenameModal());
    $("txtRenameInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); PageUI.ConfirmRenameModal(); }
    });

    // Install Modal
    $("btnCloseInstall").addEventListener("click", () => PageUI.CloseModal("modalInstall"));
    $("btnCloseInstallX").addEventListener("click", () => PageUI.CloseModal("modalInstall"));

    // Error Log Modal
    $("btnCloseErrors").addEventListener("click", () => PageUI.CloseModal("modalErrors"));
    $("btnCloseErrorsX").addEventListener("click", () => PageUI.CloseModal("modalErrors"));
    $("btnDownloadErrorLog").addEventListener("click", () => {
        if (PageUI._lastErrorLogJson) SendErrorLog(PageUI._lastErrorLogJson);
    });

    // Backdrop click closes open modal
    document.querySelectorAll(".backdrop").forEach((bd) => {
        bd.addEventListener("click", (e) => {
            if (e.target === bd) PageUI.CloseModal(bd.id);
        });
    });

    // Global keyboard shortcuts (Esc closes modal/drawer/menu; F2 renames active file)
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            if (PageUI._activeModal) { PageUI.CloseModal(); return; }
            if (document.body.classList.contains("drawer-open")) { PageUI.CloseDrawer(); return; }
            PageUI.CloseMenu();
        } else if (e.key === "F2" && !PageUI._activeModal && document.activeElement.tagName !== "INPUT") {
            const activeRow = document.querySelector("#myFiles .docWrap.active");
            if (activeRow) {
                e.preventDefault();
                PageUI.StartInlineRename(activeRow);
            }
        }
    });

    // Full-window OS file drag-and-drop (ignored during internal sidebar tile drag)
    const isFileDrag = (e) => !PageUI.DragElement && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");

    window.addEventListener("dragenter", (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        PageUI._osDragDepth++;
        PageUI.DropOverlay.classList.add("show");
        if (PageUI.EmptyState) PageUI.EmptyState.classList.add("dragover");
    });

    window.addEventListener("dragover", (e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });

    window.addEventListener("dragleave", (e) => {
        if (!isFileDrag(e)) return;
        PageUI._osDragDepth = Math.max(0, PageUI._osDragDepth - 1);
        if (PageUI._osDragDepth === 0) {
            PageUI.DropOverlay.classList.remove("show");
            if (PageUI.EmptyState) PageUI.EmptyState.classList.remove("dragover");
        }
    });

    window.addEventListener("drop", (e) => {
        if (PageUI.DragElement) return;
        PageUI._osDragDepth = 0;
        PageUI.DropOverlay.classList.remove("show");
        if (PageUI.EmptyState) PageUI.EmptyState.classList.remove("dragover");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            PageUI.FileSelect_Change(e.dataTransfer.files);
        }
    });

    // Paste PDF with Ctrl+V / Cmd+V
    window.addEventListener("paste", (e) => {
        if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) return;
        const files = e.clipboardData && e.clipboardData.files;
        if (files && files.length > 0) {
            e.preventDefault();
            PageUI.FileSelect_Change(files);
        }
    });

    // Session ID & IndexedDB bootstrap
    window.addEventListener("load", () => {
        PageUI.SessionId = window.sessionStorage.getItem("SessionId") || crypto.randomUUID();
        window.sessionStorage.setItem("SessionId", PageUI.SessionId);
        PageUI.SyncWorkspaceState();
        setTimeout(() => PageUI.PageUI_Load(), 150);
    });
})();
