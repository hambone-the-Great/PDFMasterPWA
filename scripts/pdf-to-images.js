/***************************************************************
 *  PDF Master PWA — PDF to Images
 *  Lazy-loaded on the first "To Images" / "PDF to Images" click.
 *  100% client-side. Uses only self-hosted PDF.js (/vendor/pdfjs/)
 *  to render pages and the vendored fflate (/vendor/fflate.umd.js)
 *  to bundle 2+ pages into a ZIP.
 ***************************************************************/

(function () {
    "use strict";

    if (window.PdfToImages) return;

    const MB = 1024 * 1024;
    const MAX_CANVAS_AREA = 16_000_000;   // safe canvas pixel area (mobile Safari limits are ~16.7M)
    const MAX_CANVAS_DIM = 4096;          // safe max canvas side
    const FORMATS = {
        jpeg: { mime: "image/jpeg", ext: "jpg", label: "JPEG", lossy: true },
        png:  { mime: "image/png",  ext: "png", label: "PNG",  lossy: false },
        webp: { mime: "image/webp", ext: "webp", label: "WebP", lossy: true }
    };

    const $ = (id) => document.getElementById(id);
    const yieldToUi = () => new Promise((r) => setTimeout(r, 0));

    class CancelledError extends Error {
        constructor() { super("Export cancelled"); this.name = "CancelledError"; this.cancelled = true; }
    }

    function checkCancel(job) { if (job && job.cancelled) throw new CancelledError(); }

    function formatSize(bytes) {
        if (!bytes || bytes <= 0) return "0 KB";
        if (bytes < MB) return Math.max(1, Math.round(bytes / 1024)) + " KB";
        return (bytes / MB).toFixed(bytes >= 10 * MB ? 1 : 2) + " MB";
    }

    function formatTime(ms) {
        if (ms < 1000) return Math.max(1, Math.round(ms)) + " ms";
        if (ms < 60000) return (ms / 1000).toFixed(1) + " s";
        return Math.floor(ms / 60000) + " min " + Math.round((ms % 60000) / 1000) + " s";
    }

    function toast(kind, title, detail) {
        if (typeof NotifyToast === "function") NotifyToast(kind, title, detail);
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }

    function baseName(name) {
        const base = (typeof PdfName !== "undefined") ? PdfName.Base(name) : String(name || "Document").replace(/\.pdf$/i, "");
        return (base || "Document").replace(/[\\/:*?"<>|]+/g, "_");
    }

    function downloadBlob(blob, fileName) {
        const url = URL.createObjectURL(blob);
        ui.objectUrls.push(url);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
    }

    function revokeUrls() {
        ui.objectUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) {} });
        ui.objectUrls = [];
    }

    function supportsWebp() {
        try {
            const c = document.createElement("canvas");
            c.width = 1; c.height = 1;
            return c.toDataURL("image/webp").indexOf("data:image/webp") === 0;
        } catch (e) { return false; }
    }

    /* ======================= Page range parsing ======================= */
    // Accepts "1-3, 5", "2", "4-", "-3". Returns sorted, de-duplicated page numbers.
    function parsePageRange(text, numPages) {
        const raw = String(text || "").trim();
        const total = numPages + " page" + (numPages === 1 ? "" : "s");
        if (!raw) return { error: "Enter a page range, e.g. 1-3, 5." };
        const parts = raw.split(/[,;]/).map((p) => p.trim());
        if (parts.some((p) => p === "")) return { error: "Check the commas — each part should be a page or a range like 2-4." };
        const set = new Set();
        for (const part of parts) {
            let m;
            if (/^\d+$/.test(part)) {
                const n = Number(part);
                if (n < 1 || n > numPages) return { error: "Page " + n + " is out of range (this PDF has " + total + ")." };
                set.add(n);
            } else if ((m = /^(\d*)\s*[-\u2013\u2014]\s*(\d*)$/.exec(part)) && (m[1] || m[2])) {
                let a = m[1] ? Number(m[1]) : 1;
                let b = m[2] ? Number(m[2]) : numPages;
                if (a > b) { const t = a; a = b; b = t; }
                if (a < 1 || b > numPages) return { error: "Range " + part + " is out of range (this PDF has " + total + ")." };
                for (let n = a; n <= b; n++) set.add(n);
            } else {
                return { error: "\"" + part + "\" isn't a valid page or range. Use numbers like 1-3, 5." };
            }
        }
        return { pages: [...set].sort((x, y) => x - y) };
    }

    /* ======================= Library loading ======================= */
    function loadPdfJs() {
        if (window.MobilePdfViewer && typeof window.MobilePdfViewer.LoadPdfJs === "function") {
            return window.MobilePdfViewer.LoadPdfJs();
        }
        if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
        return new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "/vendor/pdfjs/pdf.min.js";
            s.async = true;
            s.onload = () => {
                if (!window.pdfjsLib) { reject(new Error("PDF.js loaded but pdfjsLib is missing.")); return; }
                try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js"; } catch (e) {}
                resolve(window.pdfjsLib);
            };
            s.onerror = () => { s.remove(); reject(new Error("Could not load the PDF rendering library.")); };
            document.head.appendChild(s);
        });
    }

    function loadFflate() {
        if (window.fflate) return Promise.resolve(window.fflate);
        if (typeof PdfMaster !== "undefined" && typeof PdfMaster.LoadZipLibrary === "function") {
            return PdfMaster.LoadZipLibrary();
        }
        return new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = "/vendor/fflate.umd.js";
            s.async = true;
            s.onload = () => window.fflate ? resolve(window.fflate) : reject(new Error("fflate failed to load."));
            s.onerror = () => { s.remove(); reject(new Error("Could not load /vendor/fflate.umd.js")); };
            document.head.appendChild(s);
        });
    }

    /* ======================= Styles (injected once, uses PDF Master tokens) ======================= */
    function injectStyles() {
        if ($("pdfToImagesStyles")) return;
        const css = [
"#modalPdfToImages .modal { width: min(520px, 100%); }",
".p2i-section { margin: 0 0 14px; }",
".p2i-label { display: block; font-size: 12.5px; font-weight: 600; color: var(--text-secondary); margin: 0 2px 6px; }",
".p2i-chips { display: grid; gap: 8px; }",
".p2i-chips.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }",
".p2i-chips.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
".p2i-chip { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; min-height: 44px; padding: 4px 6px; border-radius: var(--radius-md); border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-secondary); font-size: 13px; font-weight: 600; min-width: 0; }",
".p2i-chip small { font-size: 10.5px; font-weight: 500; color: var(--text-muted); white-space: nowrap; }",
".p2i-chip:hover { background: var(--bg-hover); color: var(--text-primary); border-color: var(--accent-text); }",
".p2i-chip[aria-checked=\"true\"] { background: var(--accent-soft); color: var(--accent-text); border-color: var(--accent-text); }",
".p2i-chip[aria-checked=\"true\"] small { color: var(--accent-text); }",
".p2i-chip:disabled { opacity: .55; cursor: default; }",
".p2i-quality { display: flex; align-items: center; gap: 10px; margin-top: 10px; }",
".p2i-quality[hidden] { display: none; }",
".p2i-quality label { font-size: 12.5px; font-weight: 600; color: var(--text-secondary); white-space: nowrap; }",
".p2i-quality input[type=\"range\"] { flex: 1; min-width: 0; accent-color: var(--accent); height: 28px; margin: 0; }",
".p2i-quality output { min-width: 42px; text-align: right; font-size: 12.5px; font-weight: 600; color: var(--text-primary); font-variant-numeric: tabular-nums; }",
".p2i-range { display: flex; align-items: center; gap: 8px; margin-top: 8px; }",
".p2i-range[hidden] { display: none; }",
".p2i-range input { flex: 1; min-width: 0; height: 40px; padding: 0 12px; border-radius: var(--radius-md); border: 1px solid var(--border-strong); background: var(--bg-input); color: var(--text-primary); font-size: 14px; }",
".p2i-range input:focus { outline: none; border-color: var(--accent-text); box-shadow: 0 0 0 3px var(--accent-soft); }",
".p2i-range input[aria-invalid=\"true\"] { border-color: var(--danger); }",
".p2i-hint { font-size: 11.5px; color: var(--text-muted); margin: 6px 2px 0; line-height: 1.45; }",
".p2i-error { font-size: 12px; color: var(--danger); margin: 6px 2px 0; }",
".p2i-error:empty { display: none; }",
".p2i-progress { margin: 4px 0 10px; }",
".p2i-progress[hidden], .p2i-result[hidden], #p2iSettings[hidden] { display: none; }",
".p2i-progress-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--text-secondary); margin-bottom: 6px; }",
".p2i-progress-head span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
".p2i-bar { height: 8px; border-radius: 999px; background: var(--bg-app); border: 1px solid var(--border-subtle); overflow: hidden; }",
".p2i-bar i { display: block; height: 100%; width: 0; background: var(--accent); border-radius: 999px; transition: width .2s; }",
".p2i-result { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-app); padding: 12px 14px; margin: 4px 0 10px; }",
".p2i-result h3 { margin: 0 0 8px; font-size: 13.5px; display: flex; align-items: center; gap: 6px; }",
".p2i-result h3 svg.i { width: 16px; height: 16px; color: var(--trust-green); }",
".p2i-result.warn h3 svg.i { color: var(--warning, #F59E0B); }",
".p2i-total { font-size: 18px; font-weight: 700; letter-spacing: -0.01em; color: var(--text-primary); overflow-wrap: anywhere; }",
".p2i-result dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 10px 0 0; font-size: 12.5px; }",
".p2i-result dt { color: var(--text-muted); }",
".p2i-result dd { margin: 0; color: var(--text-primary); min-width: 0; overflow-wrap: anywhere; }",
".p2i-result p { margin: 8px 0 0; font-size: 12px; color: var(--text-secondary); line-height: 1.45; }",
"#modalPdfToImages .m-foot { flex-wrap: wrap; }",
"#modalPdfToImages .m-foot .btn-cta svg.i { width: 16px; height: 16px; }",
"#modalPdfToImages .m-file .trunc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }",
"@media (max-width: 480px) {",
"  #modalPdfToImages .m-head { padding: 16px 16px 12px; }",
"  #modalPdfToImages .m-file { margin: 0 16px 12px; }",
"  #modalPdfToImages .m-body { padding: 0 16px; }",
"  #modalPdfToImages .m-foot { padding: 12px 16px 16px; }",
"  .p2i-chip { font-size: 12.5px; }",
"  #modalPdfToImages .m-foot { gap: 8px; }",
"  #modalPdfToImages .m-foot button { white-space: nowrap; padding-left: 12px; padding-right: 12px; }",
"}"
        ].join("\n");
        const style = document.createElement("style");
        style.id = "pdfToImagesStyles";
        style.textContent = css;
        document.head.appendChild(style);
    }

    /* ======================= Modal DOM ======================= */
    function buildModal() {
        if ($("modalPdfToImages")) return;
        injectStyles();
        const webp = supportsWebp();
        const wrap = document.createElement("div");
        wrap.innerHTML = [
'  <div class="backdrop" id="modalPdfToImages" role="dialog" aria-modal="true" aria-labelledby="p2iTitle">',
'    <div class="modal">',
'      <div class="m-head">',
'        <div class="m-badge"><svg class="i"><use href="#i-to-images"/></svg></div>',
'        <div>',
'          <h2 id="p2iTitle">PDF to Images</h2>',
'          <p><svg class="i"><use href="#i-shield"/></svg>Export pages as JPG, PNG' + (webp ? ", or WebP" : "") + ' — processed locally, never uploaded</p>',
'        </div>',
'        <button type="button" class="m-close" id="btnP2iCloseX" aria-label="Close"><svg class="i"><use href="#i-x"/></svg></button>',
'      </div>',
'',
'      <div class="m-file">',
'        <span class="tag">PDF</span>',
'        <span class="trunc" id="p2iFileName">Document.pdf</span>',
'        <span class="meta" id="p2iFileMeta"></span>',
'      </div>',
'',
'      <div class="m-body">',
'        <div id="p2iSettings">',
'          <div class="p2i-section">',
'            <span class="p2i-label" id="p2iFormatLabel">Format</span>',
'            <div class="p2i-chips ' + (webp ? "three" : "two") + '" role="radiogroup" aria-labelledby="p2iFormatLabel" id="p2iFormats">',
'              <button type="button" class="p2i-chip" role="radio" data-format="jpeg" aria-checked="true">JPEG<small>Smaller files</small></button>',
'              <button type="button" class="p2i-chip" role="radio" data-format="png" aria-checked="false">PNG<small>Lossless</small></button>',
(webp ? '              <button type="button" class="p2i-chip" role="radio" data-format="webp" aria-checked="false">WebP<small>Smallest</small></button>' : ""),
'            </div>',
'            <div class="p2i-quality" id="p2iQualityRow">',
'              <label for="p2iQuality">Quality</label>',
'              <input type="range" id="p2iQuality" min="60" max="100" step="1" value="90" />',
'              <output id="p2iQualityOut" for="p2iQuality">90%</output>',
'            </div>',
'          </div>',
'',
'          <div class="p2i-section">',
'            <span class="p2i-label" id="p2iDpiLabel">Resolution</span>',
'            <div class="p2i-chips three" role="radiogroup" aria-labelledby="p2iDpiLabel" id="p2iDpis">',
'              <button type="button" class="p2i-chip" role="radio" data-dpi="72" aria-checked="false">72 DPI<small>Small / Web</small></button>',
'              <button type="button" class="p2i-chip" role="radio" data-dpi="150" aria-checked="true">150 DPI<small>Standard</small></button>',
'              <button type="button" class="p2i-chip" role="radio" data-dpi="300" aria-checked="false">300 DPI<small>High / Print</small></button>',
'            </div>',
'          </div>',
'',
'          <div class="p2i-section">',
'            <span class="p2i-label" id="p2iPagesLabel">Pages</span>',
'            <div class="p2i-chips two" role="radiogroup" aria-labelledby="p2iPagesLabel" id="p2iPageModes">',
'              <button type="button" class="p2i-chip" role="radio" data-pages="all" aria-checked="true" id="p2iAllPages">All pages<small id="p2iAllPagesSub"></small></button>',
'              <button type="button" class="p2i-chip" role="radio" data-pages="range" aria-checked="false">Page range<small>e.g. 1-3, 5</small></button>',
'            </div>',
'            <div class="p2i-range" id="p2iRangeRow" hidden>',
'              <input type="text" id="p2iRange" inputmode="numeric" autocomplete="off" placeholder="e.g. 1-3, 5" aria-label="Page range" aria-describedby="p2iRangeError" />',
'            </div>',
'            <div class="p2i-error" id="p2iRangeError" role="alert"></div>',
'            <p class="p2i-hint" id="p2iOutputHint"></p>',
'          </div>',
'        </div>',
'',
'        <div class="p2i-progress" id="p2iProgress" hidden>',
'          <div class="p2i-progress-head"><span id="p2iStatus" role="status" aria-live="polite">Preparing…</span><span id="p2iPct">0%</span></div>',
'          <div class="p2i-bar" id="p2iBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="p2iBarFill"></i></div>',
'        </div>',
'',
'        <div class="p2i-result" id="p2iResult" hidden aria-live="polite"></div>',
'      </div>',
'',
'      <div class="m-foot">',
'        <button type="button" class="btn-ghost" id="btnP2iCancel">Cancel</button>',
'        <button type="button" class="btn-cta secondary" id="btnP2iDownload" hidden><svg class="i"><use href="#i-save"/></svg>Download</button>',
'        <button type="button" class="btn-cta secondary" id="btnP2iAgain" hidden>Export Again</button>',
'        <button type="button" class="btn-cta primary" id="btnP2iRun"><svg class="i"><use href="#i-to-images"/></svg>Export Images</button>',
'      </div>',
'    </div>',
'  </div>'
        ].join("\n");
        document.body.appendChild(wrap.firstElementChild);
        wireModal();
    }

    /* ======================= UI state ======================= */
    const ui = {
        format: "jpeg",
        quality: 0.9,
        dpi: 150,
        pageMode: "all",
        source: null,      // { name, bytes }
        numPages: 0,
        busy: false,
        job: null,         // { cancelled, renderTask }
        result: null,      // { blob, name }
        objectUrls: []
    };

    function setRadio(containerId, attr, value) {
        document.querySelectorAll("#" + containerId + " .p2i-chip").forEach((b) => {
            b.setAttribute("aria-checked", String(b.dataset[attr] === String(value)));
        });
    }

    function setBusy(busy) {
        ui.busy = busy;
        document.querySelectorAll("#modalPdfToImages .p2i-chip, #p2iQuality, #p2iRange").forEach((el) => { el.disabled = busy; });
        $("p2iSettings").style.opacity = busy ? "0.6" : "";
    }

    function setProgress(text, fraction) {
        const pct = Math.max(0, Math.min(100, Math.round((fraction || 0) * 100)));
        if (text) $("p2iStatus").textContent = text;
        $("p2iPct").textContent = pct + "%";
        $("p2iBarFill").style.width = pct + "%";
        $("p2iBar").setAttribute("aria-valuenow", String(pct));
    }

    function selectedPages() {
        if (ui.pageMode === "all") {
            const pages = [];
            for (let n = 1; n <= ui.numPages; n++) pages.push(n);
            return { pages };
        }
        return parsePageRange($("p2iRange").value, ui.numPages);
    }

    function updateOutputHint() {
        const r = selectedPages();
        const f = FORMATS[ui.format];
        if (r.error) { $("p2iOutputHint").textContent = ""; return; }
        const n = r.pages.length;
        const base = ui.source ? baseName(ui.source.name) : "Document";
        if (n === 1) {
            $("p2iOutputHint").textContent = "1 image → downloads " + base + "_page-" + r.pages[0] + "." + f.ext;
        } else {
            $("p2iOutputHint").textContent = n + " images → downloads " + base + "_images.zip";
        }
    }

    function setFormat(fmt) {
        ui.format = fmt;
        setRadio("p2iFormats", "format", fmt);
        $("p2iQualityRow").hidden = !FORMATS[fmt].lossy;
        updateOutputHint();
    }

    function setDpi(dpi) {
        ui.dpi = Number(dpi);
        setRadio("p2iDpis", "dpi", dpi);
    }

    function setPageMode(mode) {
        ui.pageMode = mode;
        setRadio("p2iPageModes", "pages", mode);
        $("p2iRangeRow").hidden = mode !== "range";
        if (mode !== "range") showRangeError("");
        updateOutputHint();
        if (mode === "range") setTimeout(() => $("p2iRange").focus(), 20);
    }

    function showRangeError(msg) {
        $("p2iRangeError").textContent = msg || "";
        $("p2iRange").setAttribute("aria-invalid", msg ? "true" : "false");
    }

    function showSource() {
        const s = ui.source;
        $("p2iFileName").textContent = s ? s.name : "No document";
        $("p2iFileName").title = s ? s.name : "";
        const bits = [];
        if (ui.numPages) bits.push(ui.numPages + " page" + (ui.numPages === 1 ? "" : "s"));
        if (s) bits.push(formatSize(s.bytes.length));
        $("p2iFileMeta").textContent = bits.join(" · ");
        $("p2iAllPagesSub").textContent = ui.numPages ? "All " + ui.numPages + " page" + (ui.numPages === 1 ? "" : "s") : "";
    }

    function resetViews() {
        revokeUrls();
        $("p2iSettings").hidden = false;
        $("p2iProgress").hidden = true;
        $("p2iResult").hidden = true;
        $("p2iResult").innerHTML = "";
        showRangeError("");
        $("btnP2iRun").hidden = false;
        $("btnP2iDownload").hidden = true;
        $("btnP2iAgain").hidden = true;
        $("btnP2iCancel").textContent = "Cancel";
        ui.result = null;
        updateOutputHint();
    }

    function hasPageUI() { return typeof PageUI !== "undefined" && !!PageUI; }

    function openModalEl() {
        if (hasPageUI() && typeof PageUI.OpenModal === "function") {
            PageUI.OpenModal("modalPdfToImages", "#btnP2iRun");
        } else {
            $("modalPdfToImages").classList.add("open");
        }
    }

    function closeModalEl() {
        if (hasPageUI() && typeof PageUI.CloseModal === "function" && PageUI._activeModal === $("modalPdfToImages")) {
            PageUI.CloseModal("modalPdfToImages");
        } else {
            $("modalPdfToImages").classList.remove("open");
        }
        revokeUrls();
        ui.result = null;
    }

    function cancelJob() {
        if (ui.job) {
            ui.job.cancelled = true;
            if (ui.job.renderTask) { try { ui.job.renderTask.cancel(); } catch (e) {} }
            setProgress("Cancelling…");
        }
    }

    function requestClose() {
        if (ui.busy) { cancelJob(); return; }
        closeModalEl();
    }

    function wireModal() {
        const modal = $("modalPdfToImages");

        document.querySelectorAll("#p2iFormats .p2i-chip").forEach((b) => b.addEventListener("click", () => setFormat(b.dataset.format)));
        document.querySelectorAll("#p2iDpis .p2i-chip").forEach((b) => b.addEventListener("click", () => setDpi(b.dataset.dpi)));
        document.querySelectorAll("#p2iPageModes .p2i-chip").forEach((b) => b.addEventListener("click", () => setPageMode(b.dataset.pages)));

        $("p2iQuality").addEventListener("input", () => {
            ui.quality = Number($("p2iQuality").value) / 100;
            $("p2iQualityOut").textContent = $("p2iQuality").value + "%";
        });
        $("p2iRange").addEventListener("input", () => {
            const v = $("p2iRange").value.trim();
            if (!v) showRangeError("");
            else { const r = parsePageRange(v, ui.numPages); showRangeError(r.error || ""); }
            updateOutputHint();
        });
        $("p2iRange").addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); runExport(); }
        });

        $("btnP2iRun").addEventListener("click", () => runExport());
        $("btnP2iAgain").addEventListener("click", () => { resetViews(); });
        $("btnP2iDownload").addEventListener("click", () => {
            if (ui.result) downloadBlob(ui.result.blob, ui.result.name);
        });
        $("btnP2iCancel").addEventListener("click", () => {
            if (ui.busy) cancelJob();
            else closeModalEl();
        });
        $("btnP2iCloseX").addEventListener("click", requestClose);

        // Backdrop: close when idle; while exporting, cancel instead of closing mid-run.
        // (The modal is created after startup, so the app's static .backdrop listeners don't cover it.)
        modal.addEventListener("click", (e) => {
            if (e.target !== modal) return;
            if (ui.busy) {
                e.stopImmediatePropagation();
                cancelJob();
            } else {
                closeModalEl();
            }
        }, true);
        document.addEventListener("keydown", (e) => {
            if (e.key !== "Escape" || !modal.classList.contains("open")) return;
            if (ui.busy) {
                e.stopImmediatePropagation();
                e.preventDefault();
                cancelJob();
            }
        }, true);

        // Keep Tab inside the dialog.
        modal.addEventListener("keydown", (e) => {
            if (e.key !== "Tab") return;
            const f = [...modal.querySelectorAll('button:not([disabled]), input:not([disabled]):not([type="hidden"])')]
                .filter((el) => el.offsetParent !== null);
            if (!f.length) return;
            const first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        });
    }

    /* ======================= Rendering ======================= */
    function canvasToBlob(canvas, mime, quality) {
        return new Promise((resolve) => {
            try { canvas.toBlob((b) => resolve(b), mime, quality); }
            catch (e) { resolve(null); }
        });
    }

    function computeScale(page) {
        const base = page.getViewport({ scale: 1 });
        let scale = ui.dpi / 72;
        const w = base.width * scale, h = base.height * scale;
        const f = Math.min(1, MAX_CANVAS_DIM / Math.max(w, h), Math.sqrt(MAX_CANVAS_AREA / Math.max(1, w * h)));
        if (f < 1) scale *= f;
        return { scale, clamped: f < 1, effectiveDpi: Math.round(scale * 72) };
    }

    async function renderPage(pdfDoc, pageNumber, fmt, job) {
        const page = await pdfDoc.getPage(pageNumber);
        let canvas = null;
        try {
            checkCancel(job);
            const sc = computeScale(page);
            const viewport = page.getViewport({ scale: sc.scale });
            const w = Math.max(1, Math.floor(viewport.width));
            const h = Math.max(1, Math.floor(viewport.height));
            canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, w, h);
            const task = page.render({ canvasContext: ctx, viewport, background: "#FFFFFF" });
            job.renderTask = task;
            try {
                await task.promise;
            } catch (err) {
                if (job.cancelled || (err && err.name === "RenderingCancelledException")) throw new CancelledError();
                throw err;
            } finally {
                job.renderTask = null;
            }
            checkCancel(job);
            const f = FORMATS[fmt];
            const blob = await canvasToBlob(canvas, f.mime, f.lossy ? ui.quality : undefined);
            checkCancel(job);
            if (!blob || blob.size === 0) throw new Error("The browser could not create the image for page " + pageNumber + ". Try a lower resolution.");
            if (blob.type && blob.type !== f.mime) throw new Error(f.label + " export isn't supported by this browser.");
            return { blob, width: w, height: h, clamped: sc.clamped, effectiveDpi: sc.effectiveDpi };
        } finally {
            if (canvas) { canvas.width = 0; canvas.height = 0; }
            try { page.cleanup(); } catch (e) {}
        }
    }

    async function runExport() {
        if (ui.busy || ui.confirming) return;
        if (!ui.source) {
            toast("info", "No document selected", "Open a PDF first.");
            return;
        }
        const sel = selectedPages();
        if (sel.error || !sel.pages.length) {
            if (ui.pageMode === "range") { showRangeError(sel.error || "Select at least one page."); $("p2iRange").focus(); }
            else toast("error", "Can't export", sel.error || "No pages to export.");
            return;
        }
        showRangeError("");
        if (typeof window.confirmLargeJob === "function") {
            ui.confirming = true;
            const proceed = await window.confirmLargeJob({
                action: "images", fileBytes: ui.source.bytes.length, pageCount: sel.pages.length, dpi: ui.dpi,
                detail: "Exporting " + sel.pages.length + " page" + (sel.pages.length === 1 ? "" : "s") + " of " + (ui.source.name || "this document") + " as images."
            });
            ui.confirming = false;
            if (!proceed || ui.busy) return;
        }
        showRangeError("");
        const pages = sel.pages;
        const fmt = ui.format;
        const f = FORMATS[fmt];
        const job = { cancelled: false, renderTask: null };
        ui.job = job;
        const started = performance.now();
        let pdfDoc = null;
        let loadingTask = null;

        revokeUrls();
        ui.result = null;
        setBusy(true);
        $("p2iResult").hidden = true;
        $("btnP2iRun").hidden = true;
        $("p2iProgress").hidden = false;
        setProgress("Preparing…", 0);

        try {
            const pdfjsLib = await loadPdfJs();
            checkCancel(job);
            loadingTask = pdfjsLib.getDocument({ data: ui.source.bytes.slice(0) });
            pdfDoc = await loadingTask.promise;
            checkCancel(job);

            const outputs = [];
            let clampedAny = false, minEffDpi = ui.dpi;
            for (let i = 0; i < pages.length; i++) {
                checkCancel(job);
                setProgress("Rendering page " + (i + 1) + " of " + pages.length + "…", i / pages.length * 0.95);
                await yieldToUi();
                checkCancel(job);
                const r = await renderPage(pdfDoc, pages[i], fmt, job);
                if (r.clamped) { clampedAny = true; minEffDpi = Math.min(minEffDpi, r.effectiveDpi); }
                outputs.push({ page: pages[i], blob: r.blob, width: r.width, height: r.height });
                setProgress(null, (i + 1) / pages.length * 0.95);
            }
            checkCancel(job);

            const base = baseName(ui.source.name);
            let blob, fileName;
            if (outputs.length === 1) {
                blob = outputs[0].blob;
                fileName = base + "_page-" + outputs[0].page + "." + f.ext;
            } else {
                setProgress("Packaging ZIP…", 0.96);
                await yieldToUi();
                const fflate = await loadFflate();
                checkCancel(job);
                const pad = Math.max(2, String(ui.numPages).length);
                const files = {};
                for (const o of outputs) {
                    files[base + "_page-" + String(o.page).padStart(pad, "0") + "." + f.ext] =
                        [new Uint8Array(await o.blob.arrayBuffer()), { level: 0 }];
                }
                checkCancel(job);
                const zipped = fflate.zipSync(files, { level: 0 });
                blob = new Blob([zipped], { type: "application/zip" });
                fileName = base + "_images.zip";
            }
            checkCancel(job);
            setProgress("Done", 1);

            ui.result = { blob, name: fileName };
            downloadBlob(blob, fileName);

            const total = outputs.reduce((s, o) => s + o.blob.size, 0);
            const elapsed = performance.now() - started;
            const qTxt = f.lossy ? ", quality " + Math.round(ui.quality * 100) + "%" : "";
            const dims = outputs[0].width + " × " + outputs[0].height + " px" + (outputs.length > 1 ? " (first page)" : "");
            const box = $("p2iResult");
            box.className = "p2i-result" + (clampedAny ? " warn" : "");
            box.innerHTML = [
'        <h3><svg class="i"><use href="#' + (clampedAny ? "i-alert" : "i-check") + '"/></svg>Exported ' + outputs.length + ' image' + (outputs.length === 1 ? "" : "s") + '</h3>',
'        <div class="p2i-total">' + escapeHtml(fileName) + '</div>',
'        <dl>',
'          <dt>Pages</dt><dd>' + escapeHtml(outputs.length === ui.numPages ? "All " + ui.numPages : outputs.map((o) => o.page).join(", ")) + '</dd>',
'          <dt>Format</dt><dd>' + f.label + qTxt + '</dd>',
'          <dt>Resolution</dt><dd>' + ui.dpi + ' DPI' + (clampedAny ? " (reduced to ~" + minEffDpi + " DPI to fit device limits)" : "") + ' · ' + dims + '</dd>',
'          <dt>Output size</dt><dd>' + formatSize(blob.size) + (outputs.length > 1 ? " ZIP (" + formatSize(total) + " of images)" : "") + '</dd>',
'          <dt>Time</dt><dd>' + formatTime(elapsed) + '</dd>',
'        </dl>',
'        <p>The download should start automatically. Use <b>Download</b> if it didn\'t.</p>'
            ].join("\n");
            box.hidden = false;
            $("p2iProgress").hidden = true;
            $("p2iSettings").hidden = true;
            $("btnP2iDownload").hidden = false;
            $("btnP2iAgain").hidden = false;
            $("btnP2iCancel").textContent = "Close";
            toast("success", "Exported " + outputs.length + " image" + (outputs.length === 1 ? "" : "s"), fileName);
        } catch (err) {
            $("p2iProgress").hidden = true;
            $("btnP2iRun").hidden = false;
            if (err && (err.cancelled || err.name === "CancelledError" || err.name === "RenderingCancelledException")) {
                toast("info", "Export cancelled", "No images were downloaded.");
            } else {
                console.error("[PDF to Images]", err);
                if (typeof PDFMaster !== "undefined" && PDFMaster && typeof PDFMaster.LogError === "function") { try { PDFMaster.LogError(err); } catch (e) {} }
                const box = $("p2iResult");
                box.className = "p2i-result warn";
                box.innerHTML = '<h3><svg class="i"><use href="#i-alert"/></svg>Export failed</h3><p>' + escapeHtml(err && err.message ? err.message : String(err)) + '</p>';
                box.hidden = false;
                toast("error", "Export failed", String(err && err.message ? err.message : err));
            }
        } finally {
            if (pdfDoc) { try { await pdfDoc.destroy(); } catch (e) {} }
            else if (loadingTask) { try { await loadingTask.destroy(); } catch (e) {} }
            ui.job = null;
            setBusy(false);
        }
    }

    /* ======================= Open ======================= */
    async function open() {
        buildModal();
        let src = null;
        try {
            if (hasPageUI() && PageUI.PdfViewerSource) {
                let uuid = PageUI.ActiveUUID;
                if (!uuid && PageUI.ActiveFiles && PageUI.ActiveFiles.length) uuid = PageUI.ActiveFiles[0].dataset.uuid;
                const pdf = uuid ? await PDFMaster.GetPdfFromUUID(uuid) : null;
                const rec = pdf && pdf.Base64Url ? pdf : PageUI.PdfViewerSource;
                if (rec && rec.Base64Url) {
                    const nm = (typeof PdfName !== "undefined" ? PdfName.WithExtension(rec.Name) : rec.Name) || "Document.pdf";
                    src = { name: nm, bytes: PdfMaster.DataUrlToBytes(rec.Base64Url) };
                }
            }
        } catch (e) {
            console.error("[PDF to Images] Could not read active document", e);
        }
        ui.source = src;
        ui.numPages = 0;
        if (src) {
            try {
                const pdfjsLib = await loadPdfJs();
                const task = pdfjsLib.getDocument({ data: src.bytes.slice(0) });
                const doc = await task.promise;
                ui.numPages = doc.numPages;
                try { await doc.destroy(); } catch (e) {}
            } catch (e) {
                console.error("[PDF to Images] Could not read page count", e);
            }
        }
        ui.format = "jpeg";
        ui.quality = 0.9;
        ui.dpi = 150;
        $("p2iQuality").value = "90";
        $("p2iQualityOut").textContent = "90%";
        $("p2iRange").value = "";
        showSource();
        setFormat("jpeg");
        setDpi(150);
        setPageMode("all");
        resetViews();
        setBusy(false);
        $("btnP2iRun").disabled = !src || !ui.numPages;
        openModalEl();
        if (src && !ui.numPages) {
            const box = $("p2iResult");
            box.className = "p2i-result warn";
            box.innerHTML = '<h3><svg class="i"><use href="#i-alert"/></svg>Couldn\'t read this PDF</h3><p>It may be damaged or password-protected.</p>';
            box.hidden = false;
        }
    }

    window.PdfToImages = { Open: open, parsePageRange };
})();
