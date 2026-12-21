/***********************************************
 *  PDF Master PWA — 2026 Document Studio UI
 *  100% Client-Side Vanilla JS
 ***********************************************/

"use strict";

var PDFMaster = new PdfMaster();

/* ============ FROSTED TOAST STACK ============ */
window.Toast = {
    maxVisible: 3,

    show(kind, title, detail, opts) {
        const stack = document.getElementById("toastStack");
        if (!stack) return;
        opts = opts || {};

        while (stack.children.length >= this.maxVisible) {
            stack.removeChild(stack.firstElementChild);
        }

        const el = document.createElement("div");
        el.className = "toast " + (kind || "info");
        el.setAttribute("role", kind === "error" ? "alert" : "status");

        const iconId = kind === "success" ? "#i-check" : kind === "error" || kind === "warning" ? "#i-alert" : "#i-info";

        const tic = document.createElement("div");
        tic.className = "tic";
        tic.innerHTML = '<svg class="i"><use href="' + iconId + '"/></svg>';

        const msg = document.createElement("div");
        msg.className = "tmsg";
        const b = document.createElement("b");
        b.textContent = title || "";
        msg.appendChild(b);
        if (detail) {
            const sm = document.createElement("small");
            sm.textContent = detail;
            msg.appendChild(sm);
        }

        el.appendChild(tic);
        el.appendChild(msg);

        if (opts.actionLabel && typeof opts.onAction === "function") {
            const act = document.createElement("button");
            act.type = "button";
            act.className = "tact";
            act.textContent = opts.actionLabel;
            act.addEventListener("click", () => {
                dismiss();
                opts.onAction();
            });
            el.appendChild(act);
        }

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "tx";
        closeBtn.setAttribute("aria-label", "Dismiss notification");
        closeBtn.innerHTML = '<svg class="i"><use href="#i-x"/></svg>';
        el.appendChild(closeBtn);

        let timer = null;
        const duration = kind === "error" ? 0 : (opts.duration || (opts.actionLabel ? 6000 : 3500));

        const dismiss = () => {
            if (timer) clearTimeout(timer);
            if (el.parentNode) el.parentNode.removeChild(el);
        };

        closeBtn.addEventListener("click", dismiss);

        const startTimer = () => {
            if (duration > 0) timer = setTimeout(dismiss, duration);
        };
        const pauseTimer = () => {
            if (timer) { clearTimeout(timer); timer = null; }
        };

        el.addEventListener("mouseenter", pauseTimer);
        el.addEventListener("mouseleave", startTimer);
        el.addEventListener("focusin", pauseTimer);
        el.addEventListener("focusout", startTimer);

        stack.appendChild(el);
        startTimer();
    }
};

/* ============ HELPERS ============ */
function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function estimatePdfBytes(pdf) {
    if (pdf.FileSize && pdf.FileSize > 0) return pdf.FileSize;
    if (pdf.Base64Size && pdf.Base64Size > 0) return Math.round(pdf.Base64Size * 0.75);
    if (pdf.Base64Url) return Math.round(pdf.Base64Url.length * 0.75);
    return 0;
}

function scorePassword(pw) {
    if (!pw) return { score: 0, label: "Enter password" };
    let score = 1;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw) && /d/.test(pw)) score++;
    if (pw.length >= 12 && /[^A-Za-z0-9]/.test(pw)) score++;
    const labels = ["Enter password", "Weak", "Fair", "Good", "Strong"];
    return { score: Math.min(4, score), label: labels[Math.min(4, score)] };
}

/* ============ PAGE UI CONTROLLER ============ */
const PageUI = {
    _viewerSource: null,
    _zoomPct: 100,
    _activeModal: null,
    _modalReturnFocus: null,
    _renameTargets: [],
    _lastErrorLogJson: null,
    _osDragDepth: 0,

    // Core DOM getters
    get MyFilesContainer() { return document.getElementById("myFiles"); },
    get FileExplorer() { return document.getElementById("fileExplorer"); },
    get UploadControl() { return document.getElementById("fileUploader"); },
    get PdfViewer() { return document.getElementById("pdfViewer"); },
    get EmptyState() { return document.getElementById("emptyState"); },
    get StageLabel() { return document.getElementById("stageLabel"); },
    get StageFileName() { return document.getElementById("stageFileName"); },
    get StagePageInfo() { return document.getElementById("stagePageInfo"); },
    get ViewControls() { return document.getElementById("viewControls"); },
    get IframeWrap() { return document.getElementById("iframeWrap"); },
    get IframeMain() { return document.getElementById("iframe_main"); },
    get LoadingPanel() { return document.getElementById("loading"); },
    get LoadingText() { return document.getElementById("loadingText"); },
    get DropOverlay() { return document.getElementById("dropOverlay"); },
    get ChkSelectAll() { return document.getElementById("chkSelectAll"); },
    get BtnSaveAll() { return document.getElementById("btnSaveAll"); },
    get MyFiles() { return document.querySelectorAll("#myFiles .docWrap"); },
    get ActiveFiles() {
        const checked = [...document.querySelectorAll("#myFiles .docWrap")].filter((row) => {
            const cb = row.querySelector(".row-check");
            return cb && cb.checked;
        });
        if (checked.length > 0) return checked;
        const active = document.querySelector("#myFiles .docWrap.active");
        return active ? [active] : [];
    },

    // Hidden state fields
    get SessionId() { return document.getElementById("SessionId").value; },
    set SessionId(v) { document.getElementById("SessionId").value = v; },
    get ActiveUUID() { return document.getElementById("ActiveUUID").value; },
    set ActiveUUID(v) { document.getElementById("ActiveUUID").value = v || ""; },
    get ActiveFileName() { return document.getElementById("ActiveFileName").value; },
    set ActiveFileName(v) { document.getElementById("ActiveFileName").value = v || ""; },
    get FileUrl() { return document.getElementById("FileUrl").value; },
    set FileUrl(v) { document.getElementById("FileUrl").value = v || ""; },
    get PageCount() { return parseInt(document.getElementById("PageCount").value || "0", 10) || 0; },
    set PageCount(v) { document.getElementById("PageCount").value = String(v || 0); },
    get RotationDegrees() { return parseInt(document.getElementById("RotationDeg").value || "0", 10) || 0; },
    set RotationDegrees(v) { document.getElementById("RotationDeg").value = String(v || 0); },
    get PdfViewerSource() { return this._viewerSource; },

    /*
     * Single source of truth for Save filename. Looks up the document currently shown
     * in the viewer (by UUID) so a rename is ALWAYS honored when downloading.
     */
    GetSaveFileName() {
        let name = "";
        const uuid = PageUI.ActiveUUID;
        if (uuid) {
            const tile = PageUI.GetTiles().find((f) => f.dataset.uuid === uuid);
            if (tile && tile.dataset.name) name = tile.dataset.name;
        }
        if (!name) name = PageUI.ActiveFileName;
        return PdfName.WithExtension(name);
    },

    /* ============ THEME ============ */
    InitTheme() {
        const current = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
        PageUI.ApplyTheme(current, false);
    },

    ApplyTheme(theme, persist = true) {
        const t = theme === "light" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", t);
        const meta = document.getElementById("metaThemeColor");
        if (meta) meta.setAttribute("content", t === "light" ? "#FFFFFF" : "#121620");
        const ic = document.querySelector("#icTheme use");
        if (ic) ic.setAttribute("href", t === "light" ? "#i-moon" : "#i-sun");
        const btn = document.getElementById("btnTheme");
        if (btn) btn.setAttribute("aria-label", t === "light" ? "Switch to dark theme" : "Switch to light theme");
        if (persist) {
            try { localStorage.setItem("pdfmaster_theme", t); } catch (e) {}
        }
        const frame = PageUI.IframeMain;
        if (frame && frame.contentWindow) {
            try { frame.contentWindow.postMessage({ type: "pdfmaster-theme", theme: t }, location.origin); } catch (e) {}
        }
    },

    ToggleTheme() {
        const cur = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
        PageUI.ApplyTheme(cur === "light" ? "dark" : "light", true);
    },

    /* ============ SIDEBAR & DRAWER ============ */
    InitSidebarState() {
        try {
            if (localStorage.getItem("pdfmaster_sb_collapsed") === "true") {
                document.getElementById("workspace").classList.add("sb-collapsed");
            }
        } catch (e) {}
    },

    ToggleSidebarCollapse() {
        const ws = document.getElementById("workspace");
        const collapsed = ws.classList.toggle("sb-collapsed");
        try { localStorage.setItem("pdfmaster_sb_collapsed", String(collapsed)); } catch (e) {}
    },

    OpenDrawer() {
        document.body.classList.add("drawer-open");
        const btn = document.getElementById("btnFiles");
        if (btn) btn.setAttribute("aria-expanded", "true");
    },

    CloseDrawer() {
        document.body.classList.remove("drawer-open");
        const btn = document.getElementById("btnFiles");
        if (btn) btn.setAttribute("aria-expanded", "false");
    },

    /* ============ MENU ============ */
    ToggleMenu(triggerBtn) {
        const menu = document.getElementById("appMenu");
        const open = !menu.classList.contains("open");
        menu.classList.toggle("open", open);
        if (triggerBtn) triggerBtn.setAttribute("aria-expanded", String(open));
    },

    CloseMenu() {
        const menu = document.getElementById("appMenu");
        if (menu) menu.classList.remove("open");
        ["btnMenu", "btnMenuM"].forEach((id) => {
            const b = document.getElementById(id);
            if (b) b.setAttribute("aria-expanded", "false");
        });
    },

    /* ============ MODALS ============ */
    OpenModal(id, focusSelector) {
        PageUI.CloseMenu();
        PageUI.CloseDrawer();
        const modal = document.getElementById(id);
        if (!modal) return;
        PageUI._modalReturnFocus = document.activeElement;
        PageUI._activeModal = modal;
        modal.classList.add("open");
        if (focusSelector) {
            const el = modal.querySelector(focusSelector);
            if (el) setTimeout(() => el.focus(), 20);
        }
    },

    CloseModal(id) {
        const modal = id ? document.getElementById(id) : PageUI._activeModal;
        if (modal) modal.classList.remove("open");
        if (PageUI._activeModal === modal) PageUI._activeModal = null;
        if (PageUI._modalReturnFocus && typeof PageUI._modalReturnFocus.focus === "function") {
            PageUI._modalReturnFocus.focus();
            PageUI._modalReturnFocus = null;
        }
    },

    /* ============ LOADING ============ */
    ShowLoadingPanel(msg) {
        if (PageUI.LoadingText) PageUI.LoadingText.textContent = msg || "Processing locally…";
        if (PageUI.LoadingPanel) PageUI.LoadingPanel.classList.add("show");
    },

    HideLoadingPanel() {
        if (PageUI.LoadingPanel) PageUI.LoadingPanel.classList.remove("show");
    },


    /* ============ ACTION AVAILABILITY (gray-out + tooltips) ============ */
    /*
     * "Selected" documents = the checked sidebar rows, or the open (active) document when
     * nothing is checked. This matches PageUI.ActiveFiles, which Rotate / Rename / Protect /
     * Merge operate on.
     *
     * Capability per action (verified from the handlers):
     *   single-document only : Markup, Split, Compress, To Images, Save, Print, Share
     *                          (each works on the document open in the viewer)
     *   one or more          : Rename, Rotate, Protect (ActiveFiles)
     *   checked rows only    : Save Selected (1 checked = PDF, 2+ = ZIP), Delete Selected
     *   two or more          : Merge
     *
     * Unavailable buttons use aria-disabled="true" + .is-disabled (never the native disabled
     * attribute) so hover tooltips and tap hints keep working.
     */
    ACTION_RULES: {
        btnRename:      { label: "Rename",   mode: "oneOrMore" },
        btnMarkup:      { label: "Markup",   mode: "single", verb: "mark up" },
        btnRotate:      { label: "Rotate",   mode: "oneOrMore" },
        btnSplit:       { label: "Split",    mode: "single", verb: "split" },
        btnMerge:       { label: "Merge",    mode: "twoOrMore" },
        btnShowProtect: { label: "Protect",  mode: "oneOrMore" },
        btnCompress:    { label: "Compress", mode: "single", verb: "compress" },
        btnPdfToImages: { label: "PDF to Images", mode: "single", verb: "export images from" },
        btnSave:        { label: "Save",     mode: "single", verb: "save" },
        btnPrint:       { label: "Print",    mode: "single", verb: "print" },
        btnShare:       { label: "Share",    mode: "single", verb: "share" },
        btnCompressMenu:    { label: "Compress", mode: "single", verb: "compress" },
        btnPdfToImagesMenu: { label: "PDF to Images", mode: "single", verb: "export images from" },
        btnShareMenu:       { label: "Share", mode: "single", verb: "share" },
        btnSaveAll:     { label: "Save Selected",   mode: "checked" },
        btnDeleteAll:   { label: "Delete Selected", mode: "checked" }
    },

    GetCheckedRows() {
        return PageUI.GetSelectedRows();
    },

    GetActionSelectionCount() {
        const checked = PageUI.GetSelectedRows().length;
        if (checked > 0) return checked;
        if (!PageUI._viewerSource) return 0;
        return document.querySelector("#myFiles .docWrap.active") || PageUI.GetTiles().length ? 1 : 0;
    },

    ActionUnavailableReason(id) {
        const rule = PageUI.ACTION_RULES[id];
        if (!rule) return "";
        const none = "Open or select a document first";
        if (rule.mode === "checked") {
            if (PageUI.GetSelectedRows().length > 0) return "";
            if (PageUI.GetTiles().length === 0) return none;
            return rule.label === "Delete Selected"
                ? "Check one or more documents to delete"
                : "Check one or more documents to save";
        }
        const n = PageUI.GetActionSelectionCount();
        if (rule.mode === "twoOrMore") return n >= 2 ? "" : "Select 2 or more documents to merge";
        if (n === 0) return none;
        if (rule.mode === "single" && n >= 2) return "Select a single document to " + rule.verb;
        return "";
    },

    SyncActionAvailability() {
        Object.keys(PageUI.ACTION_RULES).forEach((id) => {
            const btn = document.getElementById(id);
            if (!btn) return;
            if (!btn.dataset.titleEnabled) btn.dataset.titleEnabled = btn.getAttribute("title") || "";
            if (btn.hasAttribute("disabled")) btn.removeAttribute("disabled");
            const reason = PageUI.ActionUnavailableReason(id);
            if (reason) {
                btn.setAttribute("aria-disabled", "true");
                btn.classList.add("is-disabled");
                btn.setAttribute("title", reason);
            } else {
                btn.setAttribute("aria-disabled", "false");
                btn.classList.remove("is-disabled");
                if (btn.dataset.titleEnabled) btn.setAttribute("title", btn.dataset.titleEnabled);
                else btn.removeAttribute("title");
            }
        });
    },

    /* Capture-phase guard: a deactivated action never runs; instead show a short hint toast
       (works for mouse, touch taps, and keyboard Enter/Space which dispatch click). */
    GuardUnavailableActions() {
        if (PageUI._availabilityGuardWired) return;
        PageUI._availabilityGuardWired = true;
        const selector = Object.keys(PageUI.ACTION_RULES).map((id) => "#" + id).join(",");
        const block = (e) => {
            const btn = e.target && e.target.closest ? e.target.closest(selector) : null;
            if (!btn || btn.getAttribute("aria-disabled") !== "true") return;
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (e.type === "click") {
                const reason = PageUI.ActionUnavailableReason(btn.id) || "This action isn't available right now";
                const label = (PageUI.ACTION_RULES[btn.id] || {}).label || "Action";
                NotifyToast("info", label + " isn't available", reason, { duration: 3000 });
            }
        };
        document.addEventListener("click", block, true);
        document.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") block(e);
        }, true);
    },

    /* Sum bytes + pages for a set of sidebar rows (used by confirmations / large-job checks). */
    async SummarizeRows(rows) {
        const items = [];
        let bytes = 0, pages = 0;
        for (const row of rows) {
            const pdf = await PDFMaster.GetPdfFromUUID(row.dataset.uuid);
            if (!pdf) continue;
            const name = PdfName.WithExtension(row.dataset.name || pdf.Name);
            const b = estimatePdfBytes(pdf);
            let pc = pdf.PageCount || 0;
            if (!pc && pdf.Base64Url) {
                try { pc = await PDFMaster.GetPageCount(pdf.Base64Url); } catch (e) { pc = 0; }
            }
            bytes += b;
            pages += pc;
            items.push({ row, pdf, name, bytes: b, pages: pc });
        }
        return { items, bytes, pages };
    },

    /* ============ TOOLBAR & COUNTS SYNC ============ */
    SyncWorkspaceState() {
        const tiles = PageUI.GetTiles();
        const count = tiles.length;
        const hasActive = Boolean(PageUI._viewerSource && count > 0);

        const docCount = document.getElementById("docCount");
        const mCount = document.getElementById("mCount");
        if (docCount) docCount.textContent = String(count);
        if (mCount) mCount.textContent = String(count);

        const emptyHint = document.getElementById("sbEmptyHint");
        if (emptyHint) emptyHint.hidden = count > 0;

        PageUI.SyncActionAvailability();

        if (PageUI.ViewControls) PageUI.ViewControls.hidden = !hasActive;
        if (PageUI.StageLabel) PageUI.StageLabel.hidden = !hasActive;
        if (PageUI.EmptyState) PageUI.EmptyState.hidden = hasActive;
        if (PageUI.PdfViewer) PageUI.PdfViewer.hidden = !hasActive;

        // Sync tri-state Select All checkbox
        const cb = PageUI.ChkSelectAll;
        if (cb) {
            if (count === 0) {
                cb.checked = false;
                cb.indeterminate = false;
                cb.disabled = true;
            } else {
                cb.disabled = false;
                const checkedCount = tiles.filter((t) => {
                    const c = t.querySelector(".row-check");
                    return c && c.checked;
                }).length;
                cb.checked = checkedCount === count;
                cb.indeterminate = checkedCount > 0 && checkedCount < count;
            }
        }
    },

    /* ============ ZOOM ============ */
    _zoomMode: "percent", // "percent" | "fit-width"

    ViewerHash() {
        if (PageUI._zoomMode === "fit-width") return "#toolbar=0&view=FitH";
        return "#toolbar=0&zoom=" + PageUI._zoomPct;
    },

    /*
     * Chrome's built-in PDF viewer ignores CSS sizing of its <object>/<iframe> (changing the
     * frame width only changed the scrollbars) and ignores hash-only changes on the same
     * element. The reliable way to apply #zoom=NN / #view=FitH is to recreate the element
     * with the new fragment.
     */
    ApplyViewerZoom() {
        const container = PageUI.PdfViewer;
        if (!container) return;
        container.style.width = "100%";
        container.style.transform = "";
        if (window.MobilePdfViewer && MobilePdfViewer.IsActive()) {
            // Mobile PDF.js canvas viewer: rescale in place instead of reloading a native viewer.
            if (PageUI._zoomMode === "fit-width") MobilePdfViewer.SetFitWidth();
            else if (PageUI._zoomMode === "fit-page") MobilePdfViewer.SetFitPage();
            else MobilePdfViewer.SetZoomPercent(PageUI._zoomPct);
            return;
        }
        const current = container.querySelector("object, iframe");
        if (!current || !PageUI.FileUrl) return;
        const url = PageUI.FileUrl + PageUI.ViewerHash();
        let next;
        if (current.tagName === "OBJECT") {
            next = document.createElement("object");
            next.setAttribute("type", "application/pdf");
            next.setAttribute("data", url);
            next.setAttribute("aria-label", current.getAttribute("aria-label") || "PDF");
        } else {
            next = document.createElement("iframe");
            next.id = "pdfVieweriFrame";
            next.src = url;
            next.title = current.title || "PDF";
        }
        current.replaceWith(next);
    },

    UpdateZoomLabel() {
        const lbl = document.getElementById("lblZoom");
        if (lbl) lbl.textContent = PageUI._zoomMode === "fit-width" ? "Fit" : PageUI._zoomPct + "%";
        const fit = document.getElementById("btnFitWidth");
        if (fit) fit.setAttribute("aria-pressed", PageUI._zoomMode === "fit-width" ? "true" : "false");
    },

    SetZoom(pct) {
        if (!PageUI.PdfViewerSource) return;
        // Zooming from Fit Width starts from 100%.
        if (PageUI._zoomMode === "fit-width") PageUI._zoomPct = 100;
        PageUI._zoomMode = "percent";
        PageUI._zoomPct = Math.max(25, Math.min(400, Math.round(pct)));
        PageUI.UpdateZoomLabel();
        PageUI.ApplyViewerZoom();
    },

    FitWidth() {
        if (!PageUI.PdfViewerSource) return;
        PageUI._zoomMode = "fit-width";
        PageUI._zoomPct = 100;
        PageUI.UpdateZoomLabel();
        PageUI.ApplyViewerZoom();
    },

    /* ============ VIEWER ============ */
    RemovePdfViewerSource() {
        if (window.MobilePdfViewer) MobilePdfViewer.Close();
        if (PageUI.PdfViewer) PageUI.PdfViewer.innerHTML = "";
        PageUI._viewerSource = null;
        PageUI.ActiveUUID = "";
        PageUI.ActiveFileName = "";
        PageUI.FileUrl = "";
        PageUI.PageCount = 0;
        PageUI.SyncWorkspaceState();
    },

    async UpdatePageCount(pdfSrc) {
        try {
            const count = await PDFMaster.GetPageCount(pdfSrc);
            PageUI.PageCount = count;
            const lbl = document.getElementById("lblPageCount");
            if (lbl) lbl.textContent = String(count);
            if (PageUI.StagePageInfo) {
                PageUI.StagePageInfo.textContent = count === 1 ? "1 page" : count + " pages";
            }
            return count;
        } catch (err) {
            PDFMaster.LogError(err);
            return 0;
        }
    },

    async SetViewerSource(pdf) {
        try {
            if (!pdf) throw new Error("PdfViewerSource cannot be null.");

            if (pdf.BlobUrl) {
                try { URL.revokeObjectURL(pdf.BlobUrl); } catch (e) {}
                pdf.BlobUrl = "";
            }
            if (!pdf.Base64Url) {
                pdf.Base64Url = await PDF.GetBase64Url(pdf);
            }

            pdf.BlobUrl = Base64ToObjectUrl(pdf.Base64Url);
            const pageCount = pdf.PageCount > 0 ? pdf.PageCount : await PageUI.UpdatePageCount(pdf.Base64Url);
            if (pdf.PageCount !== pageCount && pageCount > 0) {
                pdf.PageCount = pageCount;
                await PDFMaster.UpdatePdfInDB(pdf);
            }
            PageUI.PageCount = pageCount;

            const lbl = document.getElementById("lblPageCount");
            if (lbl) lbl.textContent = String(pageCount);

            const displayName = PdfName.WithExtension(pdf.Name);
            PageUI.FileUrl = pdf.BlobUrl;
            PageUI.ActiveUUID = pdf.UUID;
            PageUI.ActiveFileName = displayName;
            PageUI._viewerSource = pdf;

            if (PageUI.StageFileName) PageUI.StageFileName.textContent = displayName;
            if (PageUI.StagePageInfo) PageUI.StagePageInfo.textContent = pageCount === 1 ? "1 page" : pageCount + " pages";

            // Hide resource iframe if open
            if (PageUI.IframeWrap) PageUI.IframeWrap.hidden = true;

            if (window.MobilePdfViewer) MobilePdfViewer.Close();
            PageUI.PdfViewer.innerHTML = "";
            if (window.MobilePdfViewer && MobilePdfViewer.ShouldUse()) {
                // Mobile/tablet (or no built-in PDF viewer): lazy-loaded self-hosted PDF.js canvas viewer.
                await MobilePdfViewer.Open(PageUI.PdfViewer, pdf, displayName);
            } else if (navigator.pdfViewerEnabled) {
                const viewer = document.createElement("object");
                viewer.setAttribute("type", "application/pdf");
                viewer.setAttribute("data", pdf.BlobUrl + PageUI.ViewerHash());
                viewer.setAttribute("aria-label", displayName);
                PageUI.PdfViewer.appendChild(viewer);
            } else {
                const iframe = document.createElement("iframe");
                iframe.id = "pdfVieweriFrame";
                iframe.src = pdf.BlobUrl + PageUI.ViewerHash();
                iframe.title = displayName;
                PageUI.PdfViewer.appendChild(iframe);
            }

            PageUI.SyncWorkspaceState();
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Could not display PDF", String(error));
        }
    },

    /* ============ STARTUP & INDEXEDDB LOAD ============ */
    PageUI_Load() {
        try {
            if (!PDFMaster.Database) {
                setTimeout(() => PageUI.PageUI_Load(), 150);
                return;
            }
            const query = PDFMaster.PdfTable.getAll();
            query.onsuccess = (e) => PageUI.LoadIndexDbPdfs(e);
            query.onerror = (e) => {
                PDFMaster.LogError(e);
                PageUI.SyncWorkspaceState();
            };
        } catch (error) {
            PDFMaster.LogError(error);
            PageUI.SyncWorkspaceState();
        }
    },

    async LoadIndexDbPdfs(e) {
        try {
            const pdfs = (e.target.result || []).slice();
            pdfs.sort((a, b) => (a.OrderIndex || 0) - (b.OrderIndex || 0));

            const carrier = new PdfCarrier();
            carrier.PdfList = pdfs;

            if (pdfs.length > 0) {
                await PageUI.Populate_FileExplorer(carrier, pdfs[0]);
            } else {
                PageUI.MyFilesContainer.innerHTML = "";
                PageUI.RemovePdfViewerSource();
            }
        } catch (error) {
            PDFMaster.LogError(error);
        }
    },

    async CheckPdfCarrier_ThenLoad(carrier) {
        try {
            if (!carrier || carrier.HasError) {
                PageUI.HideLoadingPanel();
                NotifyToast("error", "Operation failed", carrier && carrier.ErrorMsg ? carrier.ErrorMsg : "Unknown PDF error.");
                return false;
            }
            await PageUI.Load_PdfCarrier(carrier);
            return true;
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Error loading PDF", String(error));
            return false;
        }
    },

    async Load_PdfCarrier(pdfCarrier) {
        try {
            if (!pdfCarrier || pdfCarrier.HasError) {
                NotifyToast("error", "Error", pdfCarrier && pdfCarrier.ErrorMsg ? pdfCarrier.ErrorMsg : "Unable to load PDF.");
                PageUI.HideLoadingPanel();
                return;
            }

            const existingCount = PageUI.GetTiles().length;
            let lastPdf = null;

            for (let i = 0; i < pdfCarrier.PdfList.length; i++) {
                const pdf = pdfCarrier.PdfList[i];
                if (!pdf.UUID) pdf.UUID = crypto.randomUUID();
                pdf.Name = PdfName.WithExtension(pdf.Name, "Document");
                if (!pdf.PageCount && pdf.Base64Url) {
                    pdf.PageCount = await PDFMaster.GetPageCount(pdf.Base64Url);
                }
                if (!pdf.Base64Size && pdf.Base64Url) {
                    pdf.Base64Size = pdf.Base64Url.length;
                }
                pdf.OrderIndex = existingCount + i;

                const exists = await PDFMaster.CheckForRecordInDB(pdf);
                if (!exists) {
                    await PDFMaster.SaveToDB(pdf);
                } else {
                    await PDFMaster.UpdatePdfInDB(pdf);
                }
                lastPdf = pdf;
            }

            // Refresh explorer from DB in OrderIndex order, activating the newest added PDF
            const allQuery = PDFMaster.PdfTable.getAll();
            await new Promise((resolve) => {
                allQuery.onsuccess = async (evt) => {
                    const list = (evt.target.result || []).slice();
                    list.sort((a, b) => (a.OrderIndex || 0) - (b.OrderIndex || 0));
                    const fullCarrier = new PdfCarrier();
                    fullCarrier.PdfList = list;
                    await PageUI.Populate_FileExplorer(fullCarrier, lastPdf || list[0]);
                    resolve();
                };
                allQuery.onerror = () => resolve();
            });

            PageUI.HideLoadingPanel();
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Failed to load document", String(error));
        }
    },

    /* ============ FILE UPLOAD & DROP ============ */
    async FileSelect_Change(files) {
        try {
            if (!files || files.length === 0) return;

            const pdfFiles = [...files].filter((f) => f.type === "application/pdf" || /.pdf$/i.test(f.name));
            // Dropped/pasted pictures are converted to PDF locally (same as Image -> PDF).
            const imageFiles = [...files].filter((f) => !pdfFiles.includes(f) && ImageHelper.IsImageFile(f));
            if (pdfFiles.length === 0 && imageFiles.length === 0) {
                NotifyToast("warning", "Unsupported file", "Please select PDF files (.pdf).");
                return;
            }

            PageUI.ShowLoadingPanel(pdfFiles.length === 1 ? "Opening PDF…" : "Opening " + pdfFiles.length + " PDFs…");

            const carrier = new PdfCarrier();
            carrier.SessionId = PageUI.SessionId;
            carrier.Action = "Open";

            for (const file of pdfFiles) {
                const pdf = await PageUI.SaveLocal(file);
                if (pdf) carrier.PdfList.push(pdf);
            }

            const failedImages = [];
            for (const file of imageFiles) {
                const pdf = await ImageHelper.ConvertFileToPdf(file);
                if (pdf) carrier.PdfList.push(pdf);
                else failedImages.push(file.name);
            }
            if (failedImages.length > 0) {
                NotifyToast("error", "Image conversion failed", "Could not convert: " + failedImages.join(", "));
            }

            if (carrier.PdfList.length > 0) {
                await PageUI.Load_PdfCarrier(carrier);
                NotifyToast(
                    "success",
                    carrier.PdfList.length === 1 ? "Opened document" : "Opened " + carrier.PdfList.length + " documents",
                    carrier.PdfList.length === 1 ? carrier.PdfList[0].Name : carrier.PdfList.map((p) => p.Name).join(", ")
                );
            } else {
                PageUI.HideLoadingPanel();
            }

            if (PageUI.UploadControl) PageUI.UploadControl.value = "";
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Open failed", String(error));
        }
    },

    async SaveLocal(file) {
        try {
            const pdf = new PDF();
            pdf.UUID = crypto.randomUUID();
            pdf.SessionId = PageUI.SessionId;
            pdf.Name = PdfName.WithExtension(file.name);
            pdf.FileSize = file.size;
            pdf.Base64Url = await ReadFile(file);
            pdf.Base64Size = pdf.Base64Url.length;
            pdf.BlobUrl = Base64ToObjectUrl(pdf.Base64Url);
            pdf.PageCount = await PDFMaster.GetPageCount(pdf.Base64Url);
            return pdf;
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "Could not read file", file && file.name ? file.name : String(error));
            return null;
        }
    },

    /* ============ SIDEBAR FILE LIST RENDERING ============ */
    async Populate_FileExplorer(pdfCarrier, activePdf) {
        const container = PageUI.MyFilesContainer;
        container.innerHTML = "";
        PageUI.EnsureListDragHandlers();

        const list = pdfCarrier && pdfCarrier.PdfList ? pdfCarrier.PdfList : [];
        if (list.length === 0) {
            PageUI.RemovePdfViewerSource();
            return;
        }

        const activeUuid = (activePdf && activePdf.UUID) || PageUI.ActiveUUID || list[0].UUID;
        let resolvedActivePdf = list[0];

        list.forEach((pdf, idx) => {
            if (pdf.UUID === activeUuid) resolvedActivePdf = pdf;
            const row = PageUI.CreateDocRow(pdf, idx, pdf.UUID === activeUuid);
            container.appendChild(row);
        });

        await PageUI.SetViewerSource(resolvedActivePdf);
        PageUI.SyncWorkspaceState();
    },

    CreateDocRow(pdf, index, isActive) {
        const name = PdfName.WithExtension(pdf.Name);
        const row = document.createElement("div");
        row.className = "docWrap" + (isActive ? " active" : "");
        row.setAttribute("role", "listitem");
        row.setAttribute("draggable", "true");
        row.dataset.uuid = pdf.UUID;
        row.dataset.name = name;
        row.dataset.index = String(index);

        // Drag handle
        const grip = document.createElement("span");
        grip.className = "grip";
        grip.setAttribute("aria-hidden", "true");
        grip.title = "Drag to reorder";
        grip.innerHTML = '<svg class="i"><use href="#i-grip"/></svg>';

        // Selection checkbox
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "check row-check";
        cb.setAttribute("aria-label", "Select " + name);
        cb.addEventListener("click", (e) => {
            e.stopPropagation();
            PageUI.SyncWorkspaceState();
        });

        // Page thumbnail
        const thumb = document.createElement("div");
        thumb.className = "thumb";
        thumb.setAttribute("aria-hidden", "true");
        thumb.innerHTML = '<span class="tag">PDF</span><i></i><i></i><i></i><i></i>';

        // Metadata
        const meta = document.createElement("div");
        meta.className = "fmeta";

        const lbl = document.createElement("span");
        lbl.className = "doc_lbl trunc";
        lbl.textContent = name;
        lbl.title = name;
        lbl.addEventListener("dblclick", (e) => {
            e.stopPropagation();
            PageUI.StartInlineRename(row);
        });
        lbl.addEventListener("mouseenter", () => PageUI.ShowTipIfTruncated(lbl, row.dataset.name));
        lbl.addEventListener("mouseleave", () => PageUI.HideTip());

        const sub = document.createElement("div");
        sub.className = "fsub";
        const pagesText = pdf.PageCount ? (pdf.PageCount + " pp") : "";
        const sizeText = formatBytes(estimatePdfBytes(pdf));
        const parts = [pagesText, sizeText].filter(Boolean).join(" · ");
        const subText = document.createElement("span");
        subText.textContent = parts || "PDF";
        sub.appendChild(subText);

        if (pdf.IsProtected) {
            const lock = document.createElement("span");
            lock.className = "lock";
            lock.innerHTML = '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>AES-256';
            sub.appendChild(lock);
        }

        meta.appendChild(lbl);
        meta.appendChild(sub);

        // Quick hover/mobile actions (Reload, Delete)
        const quick = document.createElement("div");
        quick.className = "quick";

        const reloadBtn = document.createElement("button");
        reloadBtn.type = "button";
        reloadBtn.title = "Reload preview";
        reloadBtn.setAttribute("aria-label", "Reload " + name);
        reloadBtn.innerHTML = '<svg class="i"><use href="#i-reload"/></svg>';
        reloadBtn.addEventListener("click", async (e) => {
            e.stopPropagation();
            const fresh = await PDFMaster.GetPdfFromUUID(row.dataset.uuid);
            if (fresh) {
                await PageUI.ActivateRow(row, fresh);
                NotifyToast("info", "Reloaded", row.dataset.name);
            }
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "del";
        delBtn.title = "Delete document";
        delBtn.setAttribute("aria-label", "Delete " + name);
        delBtn.innerHTML = '<svg class="i"><use href="#i-trash"/></svg>';
        delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            PageUI.DeleteSingleRow(row);
        });

        quick.appendChild(reloadBtn);
        quick.appendChild(delBtn);

        row.appendChild(grip);
        row.appendChild(cb);
        row.appendChild(thumb);
        row.appendChild(meta);
        row.appendChild(quick);

        // Row click activates the PDF in viewer (uses live dataset.name!)
        row.addEventListener("click", async (e) => {
            if (e.target.closest("input") || e.target.closest("button")) return;
            if (e.shiftKey) {
                cb.checked = !cb.checked;
                PageUI.SyncWorkspaceState();
                return;
            }
            const fresh = await PDFMaster.GetPdfFromUUID(row.dataset.uuid);
            if (fresh) {
                // Honor live dataset.name
                fresh.Name = row.dataset.name || fresh.Name;
                await PageUI.ActivateRow(row, fresh);
                PageUI.CloseDrawer();
            }
        });

        // Drag-and-drop reorder events (preserving 100% of uncommitted fixes!)
        row.addEventListener("dragstart", PageUI.DragElement_Start);
        row.addEventListener("dragover", PageUI.DragElement_Over);
        row.addEventListener("dragleave", PageUI.DragElement_Leave);
        row.addEventListener("drop", PageUI.DragElement_Drop);
        row.addEventListener("dragend", PageUI.DragElement_End);

        return row;
    },

    async ActivateRow(row, pdf) {
        PageUI.GetTiles().forEach((t) => t.classList.remove("active"));
        row.classList.add("active");
        await PageUI.SetViewerSource(pdf);
    },

    /* ============ TOOLTIP ============ */
    ShowTipIfTruncated(el, text) {
        if (!el || el.scrollWidth <= el.clientWidth) return;
        const tip = document.getElementById("filenameTip");
        if (!tip) return;
        tip.textContent = text;
        const r = el.getBoundingClientRect();
        tip.style.left = Math.min(r.left, window.innerWidth - 370) + "px";
        tip.style.top = (r.bottom + 6) + "px";
        tip.classList.add("show");
    },

    HideTip() {
        const tip = document.getElementById("filenameTip");
        if (tip) tip.classList.remove("show");
    },

    /* ============ INLINE & MODAL RENAME (PRESERVES RENAME-ON-SAVE FIX) ============ */
    StartInlineRename(row) {
        const lbl = row.querySelector(".doc_lbl");
        if (!lbl || row.querySelector(".inline-rename-input")) return;

        const currentBase = PdfName.Base(row.dataset.name);
        const input = document.createElement("input");
        input.type = "text";
        input.className = "inline-rename-input";
        input.value = currentBase;
        input.setAttribute("aria-label", "Rename document");

        lbl.hidden = true;
        lbl.parentNode.insertBefore(input, lbl);
        input.focus();
        input.select();

        let committed = false;
        const finish = async (save) => {
            if (committed) return;
            committed = true;
            const raw = input.value;
            if (input.parentNode) input.parentNode.removeChild(input);
            lbl.hidden = false;

            if (!save) return;
            const cleaned = PdfName.Clean(raw);
            if (!cleaned) {
                NotifyToast("warning", "Invalid filename", "Please enter a valid name.");
                return;
            }
            await PageUI.ApplyRenameToRows([row], cleaned);
        };

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); finish(true); }
            else if (e.key === "Escape") { e.preventDefault(); finish(false); }
        });
        input.addEventListener("blur", () => finish(true));
    },

    BtnRename_Click() {
        const selected = PageUI.ActiveFiles.filter((f) => f.classList && f.classList.contains("docWrap"));
        if (selected.length === 0) {
            NotifyToast("info", "No document selected", "Select a document to rename.");
            return;
        }
        PageUI._renameTargets = selected;
        const input = document.getElementById("txtRenameInput");
        const sub = document.getElementById("renameSubtitle");
        const err = document.getElementById("renameError");
        if (err) err.textContent = "";

        if (selected.length === 1) {
            if (sub) sub.textContent = "Enter a new filename (.pdf added automatically)";
            input.value = PdfName.Base(selected[0].dataset.name) || "Document";
        } else {
            if (sub) sub.textContent = "Renaming " + selected.length + " selected files — an enumerated suffix (1), (2)… will be added.";
            input.value = PdfName.Base(selected[0].dataset.name) || "Document";
        }

        PageUI.OpenModal("modalRename", "#txtRenameInput");
        setTimeout(() => input.select(), 30);
    },

    async ConfirmRenameModal() {
        const input = document.getElementById("txtRenameInput");
        const err = document.getElementById("renameError");
        const cleaned = PdfName.Clean(input.value);
        if (!cleaned) {
            if (err) err.textContent = "Please enter a valid file name.";
            input.focus();
            return;
        }
        const targets = PageUI._renameTargets || [];
        PageUI.CloseModal("modalRename");

        // Batch rename (2+ documents): confirm with a preview of the resulting names.
        if (targets.length >= 2 && window.PdfConfirm) {
            const ok = await PdfConfirm.ask({
                title: "Rename " + targets.length + " documents?",
                subtitle: "An enumerated suffix (1), (2)… is added to each name",
                icon: "rename",
                confirmLabel: "Rename Documents",
                cancelLabel: "Cancel",
                returnFocus: document.getElementById("btnRename"),
                build(body) {
                    PdfConfirm.summary(body, targets.length + " selected documents will be renamed:");
                    PdfConfirm.list(body, "", targets.map((row, i) => ({
                        from: PdfName.WithExtension(row.dataset.name),
                        to: cleaned + " (" + (i + 1) + ").pdf"
                    })));
                }
            });
            if (!ok) {
                // Cancel: names stay unchanged; return to the rename dialog with the typed name.
                PageUI.OpenModal("modalRename", "#txtRenameInput");
                return;
            }
        }
        await PageUI.ApplyRenameToRows(targets, cleaned);
    },

    async ApplyRenameToRows(rows, baseName) {
        if (!rows || rows.length === 0) return;
        PageUI.ShowLoadingPanel("Renaming…");
        try {
            let lastRenamed = "";
            for (let i = 0; i < rows.length; i++) {
                const docWrap = rows[i];
                const newName = (rows.length > 1 ? baseName + " (" + (i + 1) + ")" : baseName) + ".pdf";
                const pdf = await PDFMaster.GetPdfFromUUID(docWrap.dataset.uuid);
                if (!pdf) continue;

                pdf.Name = newName;
                docWrap.dataset.name = newName;

                const lbl = docWrap.querySelector(".doc_lbl");
                if (lbl) {
                    lbl.textContent = newName;
                    lbl.title = newName;
                }

                if (docWrap.dataset.uuid === PageUI.ActiveUUID) {
                    PageUI.ActiveFileName = newName;
                    if (PageUI._viewerSource) PageUI._viewerSource.Name = newName;
                    if (PageUI.StageFileName) PageUI.StageFileName.textContent = newName;
                }

                await PDFMaster.UpdatePdfInDB(pdf);
                lastRenamed = newName;
            }
            NotifyToast("success", "Renamed", rows.length > 1 ? rows.length + " files renamed" : lastRenamed);
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "Rename failed", String(error));
        } finally {
            PageUI.HideLoadingPanel();
        }
    },

    /* ============ DELETE WITH UNDO ============ */
    async DeleteSingleRow(row) {
        try {
            const uuid = row.dataset.uuid;
            const deletedPdf = await PDFMaster.GetPdfFromUUID(uuid);
            if (!deletedPdf) return;

            await PDFMaster.DeletePdfFromDB(uuid);
            const wasActive = uuid === PageUI.ActiveUUID;
            const deletedIndex = PageUI.GetTiles().indexOf(row);
            if (row.parentNode) row.parentNode.removeChild(row);
            await PageUI.SaveDocumentOrder();

            const remaining = PageUI.GetTiles();
            if (remaining.length === 0) {
                PageUI.RemovePdfViewerSource();
            } else if (wasActive) {
                // Select the nearest remaining document (the next one, or the previous if it was last).
                const neighbor = remaining[Math.min(Math.max(deletedIndex, 0), remaining.length - 1)];
                const nextPdf = await PDFMaster.GetPdfFromUUID(neighbor.dataset.uuid);
                if (nextPdf) await PageUI.ActivateRow(neighbor, nextPdf);
            }
            PageUI.SyncWorkspaceState();

            NotifyToast("info", "Deleted document", deletedPdf.Name, {
                actionLabel: "Undo",
                duration: 6000,
                onAction: async () => {
                    await PDFMaster.SaveToDB(deletedPdf);
                    const q = PDFMaster.PdfTable.getAll();
                    q.onsuccess = async (evt) => {
                        const list = (evt.target.result || []).slice();
                        list.sort((a, b) => (a.OrderIndex || 0) - (b.OrderIndex || 0));
                        const c = new PdfCarrier();
                        c.PdfList = list;
                        await PageUI.Populate_FileExplorer(c, deletedPdf);
                        NotifyToast("success", "Restored", deletedPdf.Name);
                    };
                }
            });
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "Delete failed", String(error));
        }
    },

    /* ============ DELETE SELECTED (WITH CONFIRMATION) ============ */
    GetSelectedRows() {
        return PageUI.GetTiles().filter((row) => {
            const cb = row.querySelector(".row-check");
            return cb && cb.checked;
        });
    },

    BtnDeleteAll_Click() {
        const count = PageUI.GetSelectedRows().length;
        if (count === 0) return;
        const title = document.getElementById("deleteAllTitle");
        if (title) title.textContent = count === 1 ? "Delete 1 selected PDF?" : "Delete " + count + " selected PDFs?";
        const msg = document.getElementById("deleteAllMessage");
        if (msg) {
            msg.textContent = (count === 1
                ? "Are you sure you want to delete the selected PDF?"
                : "Are you sure you want to delete the " + count + " selected PDFs?") +
                " Unchecked documents are kept.";
        }
        PageUI.OpenModal("modalDeleteAll", "#btnCancelDeleteAll");
    },

    async ConfirmDeleteAll() {
        PageUI.CloseModal("modalDeleteAll");
        const rows = PageUI.GetSelectedRows();
        const count = rows.length;
        if (count === 0) return;
        try {
            let activeDeleted = false;
            for (const row of rows) {
                const uuid = row.dataset.uuid;
                if (uuid === PageUI.ActiveUUID) activeDeleted = true;
                await PDFMaster.DeletePdfFromDB(uuid);
                if (row.parentNode) row.parentNode.removeChild(row);
            }
            await PageUI.SaveDocumentOrder();

            const remaining = PageUI.GetTiles();
            if (remaining.length === 0) {
                PageUI.CloseResourceIframe();
                PageUI.RemovePdfViewerSource();
                PageUI._zoomMode = "percent";
                PageUI._zoomPct = 100;
                PageUI.UpdateZoomLabel();
            } else if (activeDeleted) {
                // The viewed PDF was deleted: open the first remaining document.
                const first = remaining[0];
                const nextPdf = await PDFMaster.GetPdfFromUUID(first.dataset.uuid);
                if (nextPdf) {
                    nextPdf.Name = first.dataset.name || nextPdf.Name;
                    await PageUI.ActivateRow(first, nextPdf);
                }
            }
            // Otherwise the viewed PDF was not selected, so it stays open.
            PageUI.SyncWorkspaceState();
            NotifyToast("success", count === 1 ? "Deleted 1 PDF" : "Deleted " + count + " PDFs",
                remaining.length === 0 ? "No documents remain." : remaining.length + (remaining.length === 1 ? " document" : " documents") + " kept.");
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "Delete selected failed", String(error));
        }
    },

    /* ============ MARKUP ============ */
    async BtnMarkup_Click() {
        if (!PageUI.PdfViewerSource) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }
        if (!window.PdfMarkupStudio) {
            NotifyToast("error", "Markup unavailable", "Markup module did not load.");
            return;
        }
        try {
            let uuid = PageUI.ActiveUUID;
            if (!uuid) {
                const targets = PageUI.ActiveFiles;
                if (targets && targets.length > 0) uuid = targets[0].dataset.uuid;
            }
            const pdf = uuid ? await PDFMaster.GetPdfFromUUID(uuid) : null;
            if (!pdf) {
                NotifyToast("info", "No document selected", "Open a PDF first.");
                return;
            }
            await window.PdfMarkupStudio.Open(pdf, async (markedPdf, count) => {
                PageUI.ShowLoadingPanel("Saving marked-up PDF…");
                try {
                    const rsp = new PdfCarrier();
                    rsp.SessionId = PageUI.SessionId;
                    rsp.PdfList.push(markedPdf);
                    const ok = await PageUI.CheckPdfCarrier_ThenLoad(rsp);
                    if (ok) {
                        NotifyToast(
                            "success",
                            "Applied " + count + " markup" + (count === 1 ? "" : "s"),
                            markedPdf.Name || ""
                        );
                    }
                } catch (err) {
                    PageUI.HideLoadingPanel();
                    PDFMaster.LogError(err);
                    NotifyToast("error", "Could not save marked-up PDF", String(err));
                }
            });
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "Markup failed", String(error));
        }
    },

    /* ============ COMPRESS (lazy-loaded module) ============ */
    LoadCompressModule() {
        if (window.PdfCompress) return Promise.resolve(window.PdfCompress);
        if (PageUI._compressLoader) return PageUI._compressLoader;
        PageUI._compressLoader = new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "/scripts/compress.js";
            s.async = true;
            s.onload = () => window.PdfCompress ? resolve(window.PdfCompress) : reject(new Error("Compress module did not initialize."));
            s.onerror = () => { PageUI._compressLoader = null; s.remove(); reject(new Error("Could not load /scripts/compress.js")); };
            document.head.appendChild(s);
        });
        return PageUI._compressLoader;
    },

    async BtnCompress_Click() {
        if (!PageUI.PdfViewerSource) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }
        try {
            const mod = await PageUI.LoadCompressModule();
            await mod.Open();
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "Compress unavailable", String(error && error.message ? error.message : error));
        }
    },

    /* ============ PDF TO IMAGES (lazy-loaded module) ============ */
    LoadPdfToImagesModule() {
        if (window.PdfToImages) return Promise.resolve(window.PdfToImages);
        if (PageUI._pdfToImagesLoader) return PageUI._pdfToImagesLoader;
        PageUI._pdfToImagesLoader = new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "/scripts/pdf-to-images.js";
            s.async = true;
            s.onload = () => window.PdfToImages ? resolve(window.PdfToImages) : reject(new Error("PDF to Images module did not initialize."));
            s.onerror = () => { PageUI._pdfToImagesLoader = null; s.remove(); reject(new Error("Could not load /scripts/pdf-to-images.js")); };
            document.head.appendChild(s);
        });
        return PageUI._pdfToImagesLoader;
    },

    async BtnPdfToImages_Click() {
        if (!PageUI.PdfViewerSource) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }
        try {
            const mod = await PageUI.LoadPdfToImagesModule();
            await mod.Open();
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", "PDF to Images unavailable", String(error && error.message ? error.message : error));
        }
    },

    /* ============ ROTATE ============ */
    async BtnRotate_Click() {
        if (!PageUI.PdfViewerSource) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }
        try {
            const targets = PageUI.ActiveFiles;
            if (window.PdfConfirm) {
                const sum = await PageUI.SummarizeRows(targets);
                const ok = await PdfConfirm.confirmLargeJob({
                    action: "rotate", fileBytes: sum.bytes, pageCount: sum.pages,
                    detail: targets.length > 1 ? "Rotating " + targets.length + " selected documents 90° clockwise." : "",
                    returnFocus: document.getElementById("btnRotate")
                });
                if (!ok) return;
            }
            PageUI.ShowLoadingPanel("Rotating PDF…");
            PageUI.RotationDegrees = (PageUI.RotationDegrees + 90) % 360;
            const carrier = new PdfCarrier();
            carrier.SessionId = PageUI.SessionId;

            for (const file of targets) {
                const pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid);
                if (pdf) carrier.PdfList.push(pdf);
            }

            const rsp = await PDFMaster.RotateLocal(carrier);
            const ok = await PageUI.CheckPdfCarrier_ThenLoad(rsp);
            if (ok) {
                NotifyToast("success", "Rotated 90° clockwise", rsp.PdfList[0] ? rsp.PdfList[0].Name : "");
            }
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Rotate failed", String(error));
        }
    },

    /* ============ SPLIT ============ */
    ShowSplitForm() {
        if (!PageUI.PdfViewerSource) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }
        document.getElementById("splitFileName").textContent = PageUI.GetSaveFileName();
        document.getElementById("splitPageMeta").textContent = PageUI.PageCount === 1 ? "1 page" : PageUI.PageCount + " pages";
        document.getElementById("txtSplitPages").value = "";
        document.getElementById("splitError").textContent = "";
        PageUI.OpenModal("modalSplit", "#txtSplitPages");
    },

    Split_BurstPages() {
        const count = PageUI.PageCount;
        const arr = [];
        for (let i = 1; i <= count; i++) arr.push(String(i));
        document.getElementById("txtSplitPages").value = arr.join(", ");
    },

    Split_EvenPages() {
        const count = PageUI.PageCount;
        const arr = [];
        for (let i = 2; i <= count; i += 2) arr.push(String(i));
        document.getElementById("txtSplitPages").value = arr.join(", ");
    },

    Split_OddPages() {
        const count = PageUI.PageCount;
        const arr = [];
        for (let i = 1; i <= count; i += 2) arr.push(String(i));
        document.getElementById("txtSplitPages").value = arr.join(", ");
    },

    async BtnSplitPdf_Click() {
        const ranges = document.getElementById("txtSplitPages").value.trim();
        const err = document.getElementById("splitError");
        if (!ranges) {
            err.textContent = "Enter at least one page or range (e.g., 1-2, 3).";
            document.getElementById("txtSplitPages").focus();
            return;
        }
        err.textContent = "";

        try {
            const carrier = new PdfCarrier();
            carrier.SessionId = PageUI.SessionId;
            const pdf = await PDFMaster.GetPdfFromUUID(PageUI.ActiveUUID);
            if (!pdf) throw new Error("Active PDF not found.");

            if (window.PdfConfirm) {
                const pages = pdf.PageCount || PageUI.PageCount || 0;
                const ok = await PdfConfirm.confirmLargeJob({
                    action: "split", fileBytes: estimatePdfBytes(pdf), pageCount: pages,
                    detail: "Splitting " + (PdfName.WithExtension(pdf.Name) || "this document") + " into separate PDFs."
                });
                if (!ok) return; // Split dialog stays open with the entered ranges.
            }

            PageUI.CloseModal("modalSplit");
            PageUI.ShowLoadingPanel("Splitting PDF…");
            carrier.PdfList.push(pdf);

            const rsp = await PDFMaster.SplitLocal(carrier, ranges);
            const ok = await PageUI.CheckPdfCarrier_ThenLoad(rsp);
            if (ok) {
                NotifyToast("success", "Split complete", rsp.PdfList.length + " document(s) created");
            }
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Split failed", String(error));
        }
    },

    /* ============ MERGE ============ */
    async BtnMerge_Click() {
        const targets = PageUI.ActiveFiles;
        if (targets.length < 2) {
            NotifyToast("info", "Select 2+ documents", "Check at least two PDFs in the sidebar to merge them in list order.");
            return;
        }

        if (window.PdfConfirm) {
            const sum = await PageUI.SummarizeRows(targets);
            const large = PdfConfirm.isLargeJob({ action: "merge", fileBytes: sum.bytes, pageCount: sum.pages });
            const ok = await PdfConfirm.ask({
                title: "Merge " + targets.length + " documents?",
                subtitle: "Combined into one new PDF, in the order shown below",
                icon: "merge",
                confirmLabel: "Merge Documents",
                cancelLabel: "Cancel",
                returnFocus: document.getElementById("btnMerge"),
                build(body) {
                    PdfConfirm.stats(body, [
                        ["Documents", String(targets.length)],
                        ["Combined pages", sum.pages ? PdfConfirm.pagesText(sum.pages) : "—"],
                        ["Combined size", PdfConfirm.formatSize(sum.bytes) || "—"]
                    ]);
                    PdfConfirm.list(body, "Merge order (top to bottom in your Documents list)",
                        sum.items.map((it) => ({ name: it.name, meta: it.pages ? (it.pages + " pp") : "" })));
                    if (large) {
                        PdfConfirm.warningBanner(body, "Large job",
                            "Merging " + PdfConfirm.pagesText(sum.pages) + " (" + PdfConfirm.formatSize(sum.bytes) + ") is a large job. " +
                            "It is processed locally in your browser and may take a moment or briefly slow the page while it runs.");
                    }
                }
            });
            if (!ok) return;
        }

        PageUI.ShowLoadingPanel("Merging " + targets.length + " PDFs…");
        try {
            const carrier = new PdfCarrier();
            carrier.SessionId = PageUI.SessionId;

            // Preserve live sidebar DOM order!
            for (const row of targets) {
                const pdf = await PDFMaster.GetPdfFromUUID(row.dataset.uuid);
                if (pdf) carrier.PdfList.push(pdf);
            }

            const rsp = await PDFMaster.MergeLocal(carrier);
            const ok = await PageUI.CheckPdfCarrier_ThenLoad(rsp);
            if (ok && rsp.PdfList[0]) {
                NotifyToast("success", "Merged " + targets.length + " PDFs", rsp.PdfList[0].Name + " (" + rsp.PdfList[0].PageCount + " pp)");
            }
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Merge failed", String(error));
        }
    },

    /* ============ PROTECT PDF (AES-256) ============ */
    ShowProtectorForm() {
        if (!PageUI.PdfViewerSource) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }

        // Lazy-load AES-256 engine while user enters password
        PdfMaster.LoadEncryptLibrary().catch((err) => PDFMaster.LogError(err));

        const src = PageUI.PdfViewerSource;
        const name = PageUI.GetSaveFileName();
        document.getElementById("protectFileName").textContent = name;
        const metaParts = [
            PageUI.PageCount ? PageUI.PageCount + " pp" : "",
            formatBytes(estimatePdfBytes(src))
        ].filter(Boolean).join(" · ");
        document.getElementById("protectFileMeta").textContent = metaParts;

        // Reset inputs & lock approved defaults: Allow printing ON, Copying OFF, Modifying OFF
        const pw1 = document.getElementById("txtPassword");
        const pw2 = document.getElementById("txtPassword2");
        pw1.value = "";
        pw2.value = "";
        pw1.type = "password";
        pw2.type = "password";
        ["btnTogglePw1", "btnTogglePw2"].forEach((id) => {
            const b = document.getElementById(id);
            if (b) {
                b.setAttribute("aria-pressed", "false");
                b.setAttribute("aria-label", "Show password");
                const u = b.querySelector("use");
                if (u) u.setAttribute("href", "#i-eye");
            }
        });

        document.getElementById("permPrint").checked = true;
        document.getElementById("permCopy").checked = false;
        document.getElementById("permModify").checked = false;
        document.getElementById("protectError").textContent = "";
        PageUI.UpdatePasswordFeedback();

        PageUI.OpenModal("modalProtect", "#txtPassword");
    },

    UpdatePasswordFeedback() {
        const pw1 = document.getElementById("txtPassword").value;
        const pw2 = document.getElementById("txtPassword2").value;
        const bars = document.getElementById("pwStrengthBars");
        const lbl = document.getElementById("pwStrengthLabel");
        const match = document.getElementById("pwMatchMsg");

        const { score, label } = scorePassword(pw1);
        bars.className = "bars" + (score > 0 ? " s" + score : "");
        lbl.textContent = label;

        if (!pw2) {
            match.textContent = "";
            match.className = "match";
        } else if (pw1 === pw2) {
            match.textContent = "✓ Passwords match";
            match.className = "match ok";
        } else {
            match.textContent = "✕ Passwords don’t match";
            match.className = "match bad";
        }
    },

    TogglePasswordVisibility(inputId, btnId) {
        const inp = document.getElementById(inputId);
        const btn = document.getElementById(btnId);
        if (!inp || !btn) return;
        const showing = inp.type === "text";
        inp.type = showing ? "password" : "text";
        btn.setAttribute("aria-pressed", String(!showing));
        btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
        const u = btn.querySelector("use");
        if (u) u.setAttribute("href", showing ? "#i-eye" : "#i-eyeoff");
    },

    async BtnProtect_Click() {
        const pw1El = document.getElementById("txtPassword");
        const pw2El = document.getElementById("txtPassword2");
        const errEl = document.getElementById("protectError");
        const pw1 = pw1El.value;
        const pw2 = pw2El.value;

        if (!pw1) {
            errEl.textContent = "Please enter a password.";
            pw1El.focus();
            return;
        }
        if (pw1 !== pw2) {
            errEl.textContent = "Passwords don’t match. Please check and try again.";
            pw2El.focus();
            return;
        }
        errEl.textContent = "";

        if (window.PdfConfirm) {
            const sum = await PageUI.SummarizeRows(PageUI.ActiveFiles);
            const ok = await PdfConfirm.confirmLargeJob({
                action: "protect", fileBytes: sum.bytes, pageCount: sum.pages,
                detail: sum.items.length > 1 ? "Encrypting " + sum.items.length + " selected documents with AES-256." : "Encrypting this document with AES-256."
            });
            if (!ok) return; // Protect dialog stays open.
        }

        const allowPrinting = document.getElementById("permPrint").checked;
        const allowCopying = document.getElementById("permCopy").checked;
        const allowModifying = document.getElementById("permModify").checked;

        PageUI.CloseModal("modalProtect");
        PageUI.ShowLoadingPanel("Encrypting with AES-256…");

        try {
            const carrier = new PdfCarrier();
            carrier.SessionId = PageUI.SessionId;

            const targets = PageUI.ActiveFiles;
            for (const row of targets) {
                const pdf = await PDFMaster.GetPdfFromUUID(row.dataset.uuid);
                if (pdf) carrier.PdfList.push(pdf);
            }

            const rsp = await PDFMaster.ProtectLocal(carrier, pw1, {
                allowPrinting,
                allowCopying,
                allowModifying,
                allowAnnotating: allowModifying,
                allowFillingForms: allowModifying
            });

            const ok = await PageUI.CheckPdfCarrier_ThenLoad(rsp);
            if (ok && rsp.PdfList[0]) {
                NotifyToast("success", "Protected with AES-256", rsp.PdfList[0].Name);
            }
        } catch (error) {
            PageUI.HideLoadingPanel();
            PDFMaster.LogError(error);
            NotifyToast("error", "Encryption failed", String(error));
        }
    },

    /* ============ SAVE, SAVE SELECTED, PRINT, SHARE ============ */
    async BtnSave_Click() {
        if (!PageUI.FileUrl) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }
        const saveName = PageUI.GetSaveFileName();
        await PDFMaster.Download(PageUI.FileUrl, saveName);
        NotifyToast("success", "Saved", saveName);
    },

    async BtnSaveAll_Click() {
        // Save Selected: only the checked documents. 1 checked = that PDF directly; 2+ = a ZIP.
        const rows = PageUI.GetSelectedRows();
        if (rows.length === 0) {
            NotifyToast("info", "Nothing selected", "Check at least one PDF to save.");
            return;
        }

        const isZip = rows.length > 1;
        if (isZip) PageUI.ShowLoadingPanel("Creating ZIP locally…");
        try {
            const list = [];
            for (const row of rows) {
                const pdf = await PDFMaster.GetPdfFromUUID(row.dataset.uuid);
                if (pdf) {
                    if (row.dataset.name) pdf.Name = row.dataset.name;
                    list.push(pdf);
                }
            }
            if (list.length === 0) {
                NotifyToast("info", "Nothing selected", "Check at least one PDF to save.");
                return;
            }

            if (list.length > 1 && window.PdfConfirm) {
                const bytes = list.reduce((t, p) => t + estimatePdfBytes(p), 0);
                const pages = list.reduce((t, p) => t + (p.PageCount || 0), 0);
                PageUI.HideLoadingPanel();
                const ok = await PdfConfirm.confirmLargeJob({
                    action: "zip", fileBytes: bytes, pageCount: pages,
                    detail: "Packaging " + list.length + " selected documents into a ZIP file.",
                    returnFocus: PageUI.BtnSaveAll
                });
                if (!ok) return;
                PageUI.ShowLoadingPanel("Creating ZIP locally…");
            }

            if (list.length === 1) {
                const pdf = list[0];
                const saveName = PdfName.WithExtension(pdf.Name);
                const blob = new Blob([PdfMaster.DataUrlToBytes(pdf.Base64Url)], { type: "application/pdf" });
                PdfMaster.Save(blob, saveName);
                NotifyToast("success", "Saved", saveName);
                return;
            }

            const carrier = new PdfCarrier();
            carrier.SessionId = PageUI.SessionId;
            carrier.PdfList = list; // sidebar order
            const zipName = "PDF-Master-Selected.zip";
            const res = await PDFMaster.SaveAllLocal(carrier, zipName);
            if (res) {
                NotifyToast("success", "ZIP ready", zipName + " · " + res.count + " file" + (res.count === 1 ? "" : "s"));
            }
        } catch (error) {
            PDFMaster.LogError(error);
            NotifyToast("error", isZip ? "ZIP failed" : "Save failed", String(error));
        } finally {
            if (isZip) PageUI.HideLoadingPanel();
        }
    },

    BtnPrint_Click() {
        if (!PageUI.FileUrl) {
            NotifyToast("info", "No document selected", "Open a PDF first.");
            return;
        }
        const nw = window.open(PageUI.FileUrl, "_blank", "location=0,menubar=0,toolbar=0");
        if (!nw) {
            NotifyToast("warning", "Popup blocked", "Allow popups to print this PDF.");
            return;
        }
        nw.addEventListener("afterprint", () => nw.close());
        nw.addEventListener("load", () => nw.print());
    },

    // Menu item "Share Document" - same behavior as the toolbar Share button.
    Share_Document() {
        PageUI.CloseMenu();
        return PageUI.BtnShare_Click();
    },

    /**
     * Toolbar Share: opens the OS native share sheet with the active PDF attached
     * (Web Share API, Level 2 files). Everything up to navigator.share() runs
     * synchronously so the click's user activation is still valid on iOS/Android.
     * Browsers without file sharing fall back to downloading the PDF.
     */
    async BtnShare_Click() {
        const btn = document.getElementById("btnShare");
        if ((btn && btn.getAttribute("aria-disabled") === "true") || !PageUI.PdfViewerSource) {
            NotifyToast("info", "No document selected", "Open a PDF to share it.");
            return;
        }

        let fileName = PageUI.GetSaveFileName() || "Document.pdf";
        if (!/\.pdf$/i.test(fileName)) fileName += ".pdf";

        let bytes;
        try {
            bytes = PdfMaster.DataUrlToBytes(PageUI.PdfViewerSource.Base64Url);
        } catch (err) {
            console.error("Share: could not read PDF bytes", err);
            NotifyToast("error", "Share failed", "Could not read the active PDF.");
            return;
        }

        const file = new File([bytes], fileName, { type: "application/pdf" });
        const shareData = { files: [file], title: fileName };

        if (typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare(shareData)) {
            try {
                await navigator.share(shareData);
            } catch (err) {
                if (err && err.name === "AbortError") return; // user dismissed the share sheet
                console.error("Share failed", err);
                NotifyToast("error", "Share failed", "Your device could not open the share menu. Try Save instead.");
            }
            return;
        }

        // Fallback: download the active PDF so the user can share it from their files.
        PdfMaster.Save(new Blob([bytes], { type: "application/pdf" }), fileName);
        NotifyToast("info", "Sharing not supported", `Direct file sharing isn't supported in this browser — downloaded ${fileName} so you can share it from your files.`);
    },

    /* ============ INSTALL APP ============ */
    async RequestInstall() {
        PageUI.CloseMenu();
        if (AppStatus.IsStandalone()) {
            NotifyToast("info", "Already installed", "PDF Master is running in standalone app mode.");
            return;
        }
        if (AppStatus.PromptObj) {
            try {
                AppStatus.PromptObj.prompt();
                const result = await AppStatus.PromptObj.userChoice;
                if (result && result.outcome === "accepted") {
                    AppStatus.AppInstalled = true;
                    AppStatus.PromptObj = null;
                }
                return;
            } catch (err) {
                PDFMaster.LogError(err);
            }
        }
        // Fallback when beforeinstallprompt hasn't fired (iOS Safari, Firefox, etc.)
        PageUI.OpenModal("modalInstall", "#btnCloseInstall");
    },

    /* ============ SELECT ALL ============ */
    ToggleSelectAll() {
        const checked = PageUI.ChkSelectAll.checked;
        PageUI.GetTiles().forEach((row) => {
            const cb = row.querySelector(".row-check");
            if (cb) cb.checked = checked;
        });
        PageUI.SyncWorkspaceState();
    },

    /* ============ RESOURCE IFRAME & MAINTENANCE ============ */
    LoadLocalResource(e) {
        e.preventDefault();
        PageUI.CloseMenu();
        const link = e.currentTarget;
        const frame = PageUI.IframeMain;
        if (frame && !frame.dataset.titleSyncBound) {
            frame.dataset.titleSyncBound = "1";
            frame.addEventListener("load", () => {
                try {
                    const docTitle = frame.contentDocument && frame.contentDocument.title;
                    if (docTitle) {
                        const clean = docTitle.replace(/\s*·\s*PDF Master$/, "").trim();
                        if (clean) document.getElementById("iframeTitle").textContent = clean;
                    }
                } catch (err) {}
            });
        }
        document.getElementById("iframeTitle").textContent = link.textContent.trim();
        frame.src = link.getAttribute("href");
        PageUI.IframeWrap.hidden = false;
    },

    CloseResourceIframe() {
        PageUI.IframeWrap.hidden = true;
        PageUI.IframeMain.src = "about:blank";
    },

    async BtnViewErrors_Click() {
        PageUI.CloseMenu();
        const container = document.getElementById("errorLogContent");
        container.innerHTML = "Loading…";
        PageUI.OpenModal("modalErrors", "#btnCloseErrors");

        try {
            const errors = await PDFMaster.GetErrors();
            if (!errors || errors.length === 0) {
                container.textContent = "No errors recorded.";
                PageUI._lastErrorLogJson = JSON.stringify({ ErrorList: [] });
                return;
            }
            const carrier = new ErrorCarrier();
            carrier.ErrorList = errors;
            PageUI._lastErrorLogJson = JSON.stringify(carrier);

            container.innerHTML = "";
            errors.forEach((err) => {
                const div = document.createElement("div");
                div.className = "err-row";
                div.textContent = (err.date || "") + " — " + (err.error || "");
                container.appendChild(div);
            });
        } catch (err) {
            container.textContent = "Could not load error log.";
        }
    },

    // One-click download of the local error log (IndexedDB "ErrorLog") as PDF-Master-Error-Log.txt.
    async DownloadErrorLog_Click() {
        PageUI.CloseMenu();
        try {
            const errors = await PDFMaster.GetErrors();
            const carrier = new ErrorCarrier();
            carrier.ErrorList = errors || [];
            PageUI._lastErrorLogJson = JSON.stringify(carrier);
            await SendErrorLog(PageUI._lastErrorLogJson);
        } catch (err) {
            PDFMaster.LogError(err);
            NotifyToast("error", "Download failed", "Could not read the local error log.");
        }
    },

    RefreshPage() {
        PageUI.CloseMenu();
        location.reload();
    },

    async ClearCache() {
        PageUI.CloseMenu();
        if ("caches" in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
        }
        NotifyToast("success", "Cache cleared", "Reloading latest version…");
        setTimeout(() => location.reload(), 600);
    },

    ClearData() {
        PageUI.CloseMenu();
        const req = PDFMaster.PdfTable.clear();
        req.onsuccess = () => {
            PageUI.MyFilesContainer.innerHTML = "";
            PageUI.RemovePdfViewerSource();
            NotifyToast("success", "Cleared saved documents", "All local documents removed.");
        };
    },

    async ClearAll() {
        PageUI.CloseMenu();
        try { PDFMaster.PdfTable.clear(); } catch (e) {}
        try { sessionStorage.clear(); } catch (e) {}
        await PageUI.ClearCache();
    },

    /* ============ DRAG-AND-DROP REORDER (100% PRESERVED FIXES!) ============ */
    ListDragHandlersAttached: false,
    DragElement: null,
    DragElementIndex: -1,
    DragOverTile: null,

    EnsureListDragHandlers() {
        if (PageUI.ListDragHandlersAttached) return;
        PageUI.ListDragHandlersAttached = true;

        const onOver = (e) => {
            if (!PageUI.DragElement) return;
            if (PageUI.GetTileFromEvent(e)) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        };
        const onDrop = (e) => {
            if (!PageUI.DragElement) return;
            if (PageUI.GetTileFromEvent(e)) return;
            PageUI.DragElement_Drop(e);
        };
        [PageUI.MyFilesContainer, PageUI.FileExplorer].forEach((el) => {
            el.addEventListener("dragover", onOver);
            el.addEventListener("drop", onDrop);
        });
    },

    GetTileFromEvent(e) {
        const el = e.target && e.target.nodeType === Node.TEXT_NODE ? e.target.parentNode : e.target;
        if (!el || !el.closest) return null;
        const tile = el.closest(".docWrap");
        return tile && tile.parentNode === PageUI.MyFilesContainer ? tile : null;
    },

    GetTiles() {
        return [...PageUI.MyFilesContainer.children].filter((c) => c.classList.contains("docWrap"));
    },

    ClearTileDragStyles(tile) {
        if (!tile) return;
        tile.classList.remove("dragging", "dragOverDoc");
    },

    DragElement_Start(e) {
        const tile = PageUI.GetTileFromEvent(e) || (e.currentTarget && e.currentTarget.classList.contains("docWrap") ? e.currentTarget : null);
        if (!tile) return;

        PageUI.DragElement = tile;
        PageUI.DragElementIndex = PageUI.GetTiles().indexOf(tile);
        PageUI.DragOverTile = null;

        if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            try { e.dataTransfer.setData("text/plain", tile.dataset.uuid || ""); } catch (err) {}
        }
        tile.classList.add("dragging");
    },

    DragElement_Over(e) {
        if (!PageUI.DragElement) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";

        const tile = PageUI.GetTileFromEvent(e);
        if (PageUI.DragOverTile && PageUI.DragOverTile !== tile) {
            PageUI.DragOverTile.classList.remove("dragOverDoc");
        }
        if (tile && tile !== PageUI.DragElement) {
            tile.classList.add("dragOverDoc");
            PageUI.DragOverTile = tile;
        } else {
            PageUI.DragOverTile = null;
        }
    },

    DragElement_Leave(e) {
        const tile = PageUI.GetTileFromEvent(e);
        if (tile && e.relatedTarget && tile.contains(e.relatedTarget)) return;
        if (tile && tile !== PageUI.DragElement) {
            tile.classList.remove("dragOverDoc");
        }
    },

    FindTileAfterPoint(y) {
        const tiles = PageUI.GetTiles().filter((t) => t !== PageUI.DragElement);
        for (const t of tiles) {
            const r = t.getBoundingClientRect();
            if (y < r.top + r.height / 2) return t;
        }
        return null;
    },

    DragElement_Drop(e) {
        const dragged = PageUI.DragElement;
        if (!dragged || !(dragged instanceof Element) || !dragged.classList.contains("docWrap")) {
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                e.preventDefault();
                PageUI.FileSelect_Change(e.dataTransfer.files);
            }
            return;
        }

        e.preventDefault();
        e.stopPropagation();

        const container = PageUI.MyFilesContainer;
        try {
            const targetTile = PageUI.GetTileFromEvent(e);
            if (targetTile && targetTile !== dragged) {
                const tiles = PageUI.GetTiles();
                const from = tiles.indexOf(dragged);
                const to = tiles.indexOf(targetTile);
                if (from > to) targetTile.before(dragged);
                else targetTile.after(dragged);
            } else if (!targetTile) {
                const before = PageUI.FindTileAfterPoint(e.clientY);
                if (before) before.before(dragged);
                else container.appendChild(dragged);
            }
            // Safety net: dragged row must always remain a direct child of #myFiles
            if (dragged.parentNode !== container) container.appendChild(dragged);
        } catch (error) {
            PDFMaster.LogError(error);
            if (dragged.parentNode !== container) container.appendChild(dragged);
        } finally {
            PageUI.FinishTileDrag();
        }
    },

    FinishTileDrag() {
        const container = PageUI.MyFilesContainer;
        const dragged = PageUI.DragElement;

        if (dragged instanceof Element && dragged.classList.contains("docWrap") && dragged.parentNode !== container) {
            container.appendChild(dragged);
        }

        PageUI.GetTiles().forEach((t) => PageUI.ClearTileDragStyles(t));
        container.querySelectorAll(".dragOverDoc").forEach((t) => PageUI.ClearTileDragStyles(t));

        PageUI.DragElement = null;
        PageUI.DragElementIndex = -1;
        PageUI.DragOverTile = null;

        PageUI.SaveDocumentOrder();
    },

    DragElement_End(e) {
        if (PageUI.DragElement) {
            PageUI.FinishTileDrag();
        } else if (e.currentTarget) {
            PageUI.ClearTileDragStyles(e.currentTarget);
        }
    },

    async SaveDocumentOrder() {
        try {
            const tiles = PageUI.GetTiles();
            for (let i = 0; i < tiles.length; i++) {
                const file = tiles[i];
                file.dataset.index = String(i);
                const pdf = await PDFMaster.GetPdfFromUUID(file.dataset.uuid);
                if (!pdf) continue;
                pdf.OrderIndex = i;
                await PDFMaster.UpdatePdfInDB(pdf);
            }
        } catch (error) {
            PDFMaster.LogError(error);
        }
    }
};
