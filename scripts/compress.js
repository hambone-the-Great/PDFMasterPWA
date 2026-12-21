/***************************************************************
 *  PDF Master PWA — Compress to Target Size
 *  Lazy-loaded on the first Compress click. 100% client-side.
 *  Uses only the self-hosted pdf-lib (/scripts/pdf-lib.min.js) and,
 *  for the opt-in "Flatten pages to images" mode, self-hosted PDF.js
 *  (/vendor/pdfjs/). Works on Uint8Array / Blob only — no Base64
 *  round-trips inside the compression pipeline.
 ***************************************************************/

(function () {
    "use strict";

    if (window.PdfCompress) return;

    const MB = 1024 * 1024;
    const LIST_LIMIT_BYTES = 60 * MB;   // results above this are offered as a direct Blob download
    const TARGET_HEADROOM = 0.95;       // aim for <= 95% of the target to absorb estimate error
    const MAX_CORRECTIONS = 2;
    const MIN_IMAGE_BYTES = 4 * 1024;
    const MIN_IMAGE_DIM = 32;

    // Highest quality -> lowest quality.
    const IMAGE_LADDER = [
        { maxDim: 2400, quality: 0.88 },
        { maxDim: 2000, quality: 0.82 },
        { maxDim: 1800, quality: 0.76 },
        { maxDim: 1600, quality: 0.70 },
        { maxDim: 1400, quality: 0.64 },
        { maxDim: 1200, quality: 0.58 },
        { maxDim: 1050, quality: 0.52 },
        { maxDim: 900, quality: 0.46 },
        { maxDim: 780, quality: 0.40 },
        { maxDim: 660, quality: 0.34 },
        { maxDim: 900, quality: 0.42, grayscale: true },
        { maxDim: 700, quality: 0.34, grayscale: true }
    ];

    const FLATTEN_LADDER = [
        { dpi: 200, quality: 0.85 },
        { dpi: 170, quality: 0.78 },
        { dpi: 150, quality: 0.72 },
        { dpi: 130, quality: 0.66 },
        { dpi: 110, quality: 0.60 },
        { dpi: 96, quality: 0.54 },
        { dpi: 84, quality: 0.48 },
        { dpi: 72, quality: 0.42 },
        { dpi: 60, quality: 0.38 },
        { dpi: 72, quality: 0.40, grayscale: true },
        { dpi: 60, quality: 0.34, grayscale: true }
    ];

    // Preset mode steps (indexes into the ladders above).
    const PRESETS = { lossless: null, low: 1, medium: 5, high: 8 };

    const $ = (id) => document.getElementById(id);
    const yieldToUi = () => new Promise((r) => setTimeout(r, 0));

    class CancelledError extends Error {
        constructor() { super("Compression cancelled"); this.name = "CancelledError"; this.cancelled = true; }
    }

    function formatSize(bytes) {
        if (!bytes || bytes <= 0) return "0 KB";
        if (bytes < MB) return Math.max(1, Math.round(bytes / 1024)) + " KB";
        return (bytes / MB).toFixed(bytes >= 10 * MB ? 1 : 2) + " MB";
    }

    function toast(kind, title, detail) {
        if (typeof NotifyToast === "function") NotifyToast(kind, title, detail);
    }

    function describeStep(step, flatten) {
        if (!step) return "Structural optimization only (lossless)";
        const gray = step.grayscale ? ", grayscale" : "";
        if (flatten) return step.dpi + " DPI, JPEG quality " + Math.round(step.quality * 100) + "%" + gray;
        return "JPEG quality " + Math.round(step.quality * 100) + "%, max " + step.maxDim + " px" + gray;
    }

    function downloadBlob(blob, fileName) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    function compressedName(name) {
        const base = (typeof PdfName !== "undefined") ? PdfName.Base(name) : String(name || "Document").replace(/\.pdf$/i, "");
        const stem = (base || "Document").replace(/_compressed$/i, "");
        return stem + "_compressed.pdf";
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }

    /* ======================= Styles (injected once, uses PDF Master tokens) ======================= */
    function injectStyles() {
        if ($("pdfCompressStyles")) return;
        const css = `
#modalCompress .modal { width: min(540px, 100%); }
.cmp-tabs { display: flex; gap: 4px; padding: 4px; margin: 0 0 14px; border-radius: var(--radius-md); background: var(--bg-app); border: 1px solid var(--border-subtle); }
.cmp-tabs button { flex: 1; height: 36px; border-radius: calc(var(--radius-md) - 3px); font-size: 13px; font-weight: 600; color: var(--text-secondary); }
.cmp-tabs button[aria-selected="true"] { background: var(--bg-elevated); color: var(--text-primary); box-shadow: 0 1px 3px rgba(0,0,0,.25); border: 1px solid var(--border-strong); }
.cmp-label { display: block; font-size: 12.5px; font-weight: 600; color: var(--text-secondary); margin: 0 2px 6px; }
.cmp-presets { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
.cmp-chip { height: 40px; padding: 0 6px; border-radius: var(--radius-md); border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-secondary); font-size: 12.5px; font-weight: 600; white-space: nowrap; min-width: 0; }
.cmp-chip:hover { background: var(--bg-hover); color: var(--text-primary); border-color: var(--accent-text); }
.cmp-chip[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent-text); border-color: var(--accent-text); }
.cmp-chip:disabled, .cmp-tabs button:disabled { opacity: .55; cursor: default; }
.cmp-custom { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.cmp-custom label { font-size: 12.5px; font-weight: 600; color: var(--text-secondary); white-space: nowrap; }
.cmp-custom input { flex: 1; min-width: 0; height: 40px; padding: 0 12px; border-radius: var(--radius-md); border: 1px solid var(--border-strong); background: var(--bg-input); color: var(--text-primary); font-size: 14px; }
.cmp-custom input:focus { outline: none; border-color: var(--accent-text); box-shadow: 0 0 0 3px var(--accent-soft); }
.cmp-custom .unit { font-size: 12.5px; color: var(--text-muted); }
.cmp-hint { font-size: 11.5px; color: var(--text-muted); margin: 4px 2px 12px; line-height: 1.45; }
.cmp-error { font-size: 12px; color: var(--danger); margin: 0 2px 8px; }
.cmp-error:empty { display: none; }
.cmp-opts { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); padding: 4px 6px; margin: 0 0 10px; }
.cmp-opts legend { font-size: 12.5px; font-weight: 600; color: var(--text-secondary); padding: 0 6px; }
.cmp-opt { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 4px 8px; border-radius: var(--radius-md); cursor: pointer; }
.cmp-opt:hover { background: var(--bg-hover); }
.cmp-opt .pt { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.cmp-opt .pt b { font-weight: 500; font-size: 13.5px; }
.cmp-opt .pt small { color: var(--text-muted); font-size: 11.5px; }
.cmp-switch { position: relative; width: 40px; height: 22px; flex: none; appearance: none; -webkit-appearance: none; border-radius: 999px; background: var(--border-strong); transition: background .15s; cursor: pointer; margin: 0; }
.cmp-switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .15s; }
.cmp-switch:checked { background: var(--accent); }
.cmp-switch:checked::after { transform: translateX(18px); }
.cmp-switch:focus-visible { outline: 2px solid var(--accent-text); outline-offset: 2px; }
.cmp-switch:disabled { opacity: .55; }
.cmp-disk { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--text-muted); margin: 0 2px 6px; }
.cmp-disk button { color: var(--accent-text); font-weight: 600; font-size: 12px; text-decoration: underline; text-underline-offset: 2px; padding: 4px 0; }
.cmp-disk button:disabled { opacity: .55; }
.cmp-progress { margin: 4px 0 10px; }
.cmp-progress-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--text-secondary); margin-bottom: 6px; }
.cmp-progress-head span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cmp-bar { height: 8px; border-radius: 999px; background: var(--bg-app); border: 1px solid var(--border-subtle); overflow: hidden; }
.cmp-bar i { display: block; height: 100%; width: 0; background: var(--accent); border-radius: 999px; transition: width .2s; }
.cmp-result { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-app); padding: 12px 14px; margin: 4px 0 10px; }
.cmp-result h3 { margin: 0 0 8px; font-size: 13.5px; display: flex; align-items: center; gap: 6px; }
.cmp-result h3 svg.i { width: 16px; height: 16px; color: var(--trust-green); }
.cmp-result.warn h3 svg.i { color: var(--warning, #F59E0B); }
.cmp-sizes { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
.cmp-sizes .arrow { color: var(--text-muted); font-weight: 500; }
.cmp-sizes .after { color: var(--trust-green); }
.cmp-sizes .saved { font-size: 12.5px; font-weight: 600; color: var(--text-secondary); padding: 2px 8px; border-radius: 999px; background: var(--bg-elevated); border: 1px solid var(--border-subtle); }
.cmp-result dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 10px 0 0; font-size: 12.5px; }
.cmp-result dt { color: var(--text-muted); }
.cmp-result dd { margin: 0; color: var(--text-primary); min-width: 0; overflow-wrap: anywhere; }
.cmp-result p { margin: 8px 0 0; font-size: 12px; color: var(--text-secondary); line-height: 1.45; }
#modalCompress .m-foot { flex-wrap: wrap; }
#modalCompress .m-foot .btn-cta svg.i { width: 16px; height: 16px; }
#modalCompress .m-file .trunc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
@media (max-width: 480px) {
  #modalCompress .m-head { padding: 16px 16px 12px; }
  #modalCompress .m-file { margin: 0 16px 12px; }
  #modalCompress .m-body { padding: 0 16px; }
  #modalCompress .m-foot { padding: 12px 16px 16px; }
}
`;
        const style = document.createElement("style");
        style.id = "pdfCompressStyles";
        style.textContent = css;
        document.head.appendChild(style);
    }

    /* ======================= Modal DOM ======================= */
    function buildModal() {
        if ($("modalCompress")) return;
        injectStyles();
        const wrap = document.createElement("div");
        wrap.innerHTML = `
  <div class="backdrop" id="modalCompress" role="dialog" aria-modal="true" aria-labelledby="compressTitle">
    <div class="modal">
      <div class="m-head">
        <div class="m-badge"><svg class="i"><use href="#i-compress"/></svg></div>
        <div>
          <h2 id="compressTitle">Compress PDF</h2>
          <p><svg class="i"><use href="#i-shield"/></svg>Shrink to a target size — processed locally, never uploaded</p>
        </div>
        <button type="button" class="m-close" id="btnCompressCloseX" aria-label="Close"><svg class="i"><use href="#i-x"/></svg></button>
      </div>

      <div class="m-file">
        <span class="tag">PDF</span>
        <span class="trunc" id="compressFileName">Document.pdf</span>
        <span class="meta" id="compressFileSize"></span>
      </div>

      <div class="m-body">
        <div id="cmpSettings">
          <div class="cmp-tabs" role="tablist" aria-label="Compression mode">
            <button type="button" role="tab" id="cmpTabTarget" aria-selected="true" aria-controls="cmpPanelTarget">Target Size</button>
            <button type="button" role="tab" id="cmpTabPreset" aria-selected="false" aria-controls="cmpPanelPreset">Preset</button>
          </div>

          <div id="cmpPanelTarget" role="tabpanel" aria-labelledby="cmpTabTarget">
            <span class="cmp-label" id="cmpTargetLabel">Compress to under</span>
            <div class="cmp-presets" role="group" aria-labelledby="cmpTargetLabel">
              <button type="button" class="cmp-chip" data-mb="100" aria-pressed="false">100 MB</button>
              <button type="button" class="cmp-chip" data-mb="25" aria-pressed="false">25 MB</button>
              <button type="button" class="cmp-chip" data-mb="10" aria-pressed="true">10 MB</button>
              <button type="button" class="cmp-chip" data-mb="5" aria-pressed="false">5 MB</button>
            </div>
            <div class="cmp-custom">
              <label for="cmpCustomMb">Custom</label>
              <input id="cmpCustomMb" type="number" inputmode="decimal" min="0.05" step="0.1" placeholder="e.g. 1 or 0.5" aria-describedby="cmpTargetHint" />
              <span class="unit">MB</span>
            </div>
            <p class="cmp-hint" id="cmpTargetHint">PDF Master picks the best image quality that fits under your target automatically. Text stays selectable.</p>
          </div>

          <div id="cmpPanelPreset" role="tabpanel" aria-labelledby="cmpTabPreset" hidden>
            <span class="cmp-label" id="cmpPresetLabel">Compression level</span>
            <div class="cmp-presets" role="group" aria-labelledby="cmpPresetLabel">
              <button type="button" class="cmp-chip" data-preset="lossless" aria-pressed="false">Lossless</button>
              <button type="button" class="cmp-chip" data-preset="low" aria-pressed="false">Low</button>
              <button type="button" class="cmp-chip" data-preset="medium" aria-pressed="true">Medium</button>
              <button type="button" class="cmp-chip" data-preset="high" aria-pressed="false">High</button>
            </div>
            <p class="cmp-hint" id="cmpPresetHint">Lossless only rewrites the PDF structure. Low keeps the most detail; High makes the smallest files.</p>
          </div>

          <div class="cmp-error" id="cmpInputError" role="alert"></div>

          <fieldset class="cmp-opts">
            <legend>Options</legend>
            <label class="cmp-opt">
              <span class="pt"><b>Grayscale</b><small>Convert images to shades of gray for smaller files</small></span>
              <input type="checkbox" class="cmp-switch" role="switch" id="cmpGrayscale" />
            </label>
            <label class="cmp-opt">
              <span class="pt"><b>Strip metadata</b><small>Remove title, author, dates, XMP metadata &amp; thumbnails</small></span>
              <input type="checkbox" class="cmp-switch" role="switch" id="cmpStripMeta" checked />
            </label>
            <label class="cmp-opt">
              <span class="pt"><b>Flatten pages to images</b><small>Smaller, but text won't be selectable</small></span>
              <input type="checkbox" class="cmp-switch" role="switch" id="cmpFlatten" />
            </label>
          </fieldset>

          <div class="cmp-disk">
            <span>Have a very large PDF?</span>
            <button type="button" id="cmpPickDisk">Or pick a large PDF (&gt;100 MB) from disk…</button>
            <input type="file" id="cmpDiskInput" accept="application/pdf,.pdf" hidden />
          </div>
        </div>

        <div class="cmp-progress" id="cmpProgress" hidden>
          <div class="cmp-progress-head"><span id="cmpStatus" role="status" aria-live="polite">Analyzing…</span><span id="cmpPct">0%</span></div>
          <div class="cmp-bar" id="cmpBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="cmpBarFill"></i></div>
        </div>

        <div class="cmp-result" id="cmpResult" hidden aria-live="polite"></div>
      </div>

      <div class="m-foot">
        <button type="button" class="btn-ghost" id="btnCompressCancel">Cancel</button>
        <button type="button" class="btn-cta secondary" id="btnCompressDownload" hidden><svg class="i"><use href="#i-save"/></svg>Download</button>
        <button type="button" class="btn-cta secondary" id="btnCompressAgain" hidden>Compress Again</button>
        <button type="button" class="btn-cta primary" id="btnCompressRun"><svg class="i"><use href="#i-compress"/></svg>Compress</button>
      </div>
    </div>
  </div>`;
        document.body.appendChild(wrap.firstElementChild);
        wireModal();
    }

    /* ======================= UI state ======================= */
    const ui = {
        mode: "target",
        targetMb: 10,
        preset: "medium",
        source: null,       // { name, bytes, fromDisk }
        busy: false,
        job: null,          // { cancelled }
        result: null        // { bytes, name, blob }
    };

    function setBusy(busy) {
        ui.busy = busy;
        ["cmpTabTarget", "cmpTabPreset", "cmpCustomMb", "cmpGrayscale", "cmpStripMeta", "cmpFlatten", "cmpPickDisk"].forEach((id) => {
            const el = $(id); if (el) el.disabled = busy;
        });
        document.querySelectorAll("#modalCompress .cmp-chip").forEach((b) => { b.disabled = busy; });
        $("cmpSettings").style.opacity = busy ? "0.6" : "";
    }

    function setProgress(text, fraction) {
        const pct = Math.max(0, Math.min(100, Math.round((fraction || 0) * 100)));
        if (text) $("cmpStatus").textContent = text;
        $("cmpPct").textContent = pct + "%";
        $("cmpBarFill").style.width = pct + "%";
        $("cmpBar").setAttribute("aria-valuenow", String(pct));
    }

    function setMode(mode) {
        ui.mode = mode;
        $("cmpTabTarget").setAttribute("aria-selected", String(mode === "target"));
        $("cmpTabPreset").setAttribute("aria-selected", String(mode === "preset"));
        $("cmpPanelTarget").hidden = mode !== "target";
        $("cmpPanelPreset").hidden = mode !== "preset";
    }

    function showSource() {
        const s = ui.source;
        $("compressFileName").textContent = s ? s.name : "No document — pick a PDF from disk below";
        $("compressFileName").title = s ? s.name : "";
        $("compressFileSize").textContent = s ? formatSize(s.bytes.length) + (s.fromDisk ? " · from disk" : "") : "";
    }

    function resetViews() {
        $("cmpProgress").hidden = true;
        $("cmpResult").hidden = true;
        $("cmpResult").innerHTML = "";
        $("cmpInputError").textContent = "";
        $("btnCompressRun").hidden = false;
        $("btnCompressDownload").hidden = true;
        $("btnCompressAgain").hidden = true;
        $("btnCompressCancel").textContent = "Cancel";
        ui.result = null;
    }

    function openModalEl() {
        if (PageUI && typeof PageUI.OpenModal === "function") {
            PageUI.OpenModal("modalCompress", ui.mode === "target" ? "#cmpCustomMb" : "#cmpTabPreset");
        } else {
            $("modalCompress").classList.add("open");
        }
    }

    function closeModalEl() {
        if (PageUI && typeof PageUI.CloseModal === "function" && PageUI._activeModal === $("modalCompress")) {
            PageUI.CloseModal("modalCompress");
        } else {
            $("modalCompress").classList.remove("open");
        }
    }

    function cancelJob() {
        if (ui.job) {
            ui.job.cancelled = true;
            setProgress("Cancelling…");
        }
    }

    function requestClose() {
        if (ui.busy) { cancelJob(); return; }
        closeModalEl();
    }

    function wireModal() {
        const modal = $("modalCompress");

        $("cmpTabTarget").addEventListener("click", () => setMode("target"));
        $("cmpTabPreset").addEventListener("click", () => setMode("preset"));

        document.querySelectorAll("#cmpPanelTarget .cmp-chip").forEach((btn) => {
            btn.addEventListener("click", () => {
                ui.targetMb = Number(btn.dataset.mb);
                $("cmpCustomMb").value = "";
                document.querySelectorAll("#cmpPanelTarget .cmp-chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
                $("cmpInputError").textContent = "";
            });
        });
        $("cmpCustomMb").addEventListener("input", () => {
            const v = $("cmpCustomMb").value.trim();
            document.querySelectorAll("#cmpPanelTarget .cmp-chip").forEach((b) => {
                b.setAttribute("aria-pressed", String(!v && Number(b.dataset.mb) === ui.targetMb));
            });
            $("cmpInputError").textContent = "";
        });
        $("cmpCustomMb").addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); runCompression(); }
        });
        document.querySelectorAll("#cmpPanelPreset .cmp-chip").forEach((btn) => {
            btn.addEventListener("click", () => {
                ui.preset = btn.dataset.preset;
                document.querySelectorAll("#cmpPanelPreset .cmp-chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
            });
        });

        $("cmpPickDisk").addEventListener("click", () => $("cmpDiskInput").click());
        $("cmpDiskInput").addEventListener("change", async (e) => {
            const file = e.target.files && e.target.files[0];
            e.target.value = "";
            if (!file) return;
            if (!(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
                $("cmpInputError").textContent = "Please choose a PDF file.";
                return;
            }
            try {
                const bytes = new Uint8Array(await file.arrayBuffer());
                ui.source = { name: file.name || "Document.pdf", bytes, fromDisk: true };
                showSource();
                resetViews();
            } catch (err) {
                $("cmpInputError").textContent = "Could not read that file.";
            }
        });

        $("btnCompressRun").addEventListener("click", () => runCompression());
        $("btnCompressAgain").addEventListener("click", () => { resetViews(); });
        $("btnCompressDownload").addEventListener("click", () => {
            if (ui.result) downloadBlob(ui.result.blob, ui.result.name);
        });
        $("btnCompressCancel").addEventListener("click", () => {
            if (ui.busy) cancelJob();
            else closeModalEl();
        });
        $("btnCompressCloseX").addEventListener("click", requestClose);

        // Backdrop / Escape: while compressing, cancel instead of closing mid-run.
        modal.addEventListener("click", (e) => {
            if (e.target === modal && ui.busy) {
                e.stopImmediatePropagation();
                cancelJob();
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

    function readTargetBytes() {
        const custom = $("cmpCustomMb").value.trim();
        let mb = ui.targetMb;
        if (custom) {
            mb = Number(custom.replace(",", "."));
            if (!isFinite(mb) || mb <= 0) return null;
        }
        return Math.floor(mb * MB);
    }

    /* ======================= pdf-lib helpers ======================= */
    const L = () => window.PDFLib;
    const N = (s) => L().PDFName.of(s);

    function nameStr(obj) {
        if (!obj) return "";
        const s = obj.toString ? obj.toString() : String(obj);
        return s.charAt(0) === "/" ? s.substring(1) : s;
    }

    function numOf(dict, key) {
        try {
            const v = dict.lookup(N(key));
            return v instanceof L().PDFNumber ? v.asNumber() : null;
        } catch (e) { return null; }
    }

    function filtersOf(dict) {
        const out = [];
        try {
            const f = dict.lookup(N("Filter"));
            if (!f) return out;
            if (f instanceof L().PDFArray) {
                for (let i = 0; i < f.size(); i++) out.push(nameStr(f.lookup(i)));
            } else {
                out.push(nameStr(f));
            }
        } catch (e) {}
        return out;
    }

    // Returns "rgb" | "gray" | null (unsupported color space).
    function classifyColorSpace(dict) {
        let cs;
        try { cs = dict.lookup(N("ColorSpace")); } catch (e) { return null; }
        if (!cs) return null;
        if (cs instanceof L().PDFName) {
            const n = nameStr(cs);
            if (n === "DeviceRGB") return "rgb";
            if (n === "DeviceGray") return "gray";
            return null; // DeviceCMYK, named resource, etc.
        }
        if (cs instanceof L().PDFArray && cs.size() >= 2) {
            const kind = nameStr(cs.lookup(0));
            if (kind === "ICCBased") {
                try {
                    const stream = cs.lookup(1);
                    const d = stream && stream.dict ? stream.dict : null;
                    const comps = d ? numOf(d, "N") : null;
                    if (comps === 3) return "rgb";
                    if (comps === 1) return "gray";
                } catch (e) {}
                return null;
            }
            if (kind === "CalRGB") return "rgb";
            if (kind === "CalGray") return "gray";
        }
        return null; // Indexed, Separation, DeviceN, Lab, Pattern…
    }

    function hasMask(dict) {
        return dict.has(N("SMask")) || dict.has(N("Mask"));
    }

    function isImageMask(dict) {
        try {
            const v = dict.lookup(N("ImageMask"));
            return v instanceof L().PDFBool && v.asBoolean();
        } catch (e) { return false; }
    }

    function decodeArrayIsDefault(dict) {
        try {
            const d = dict.lookup(N("Decode"));
            if (!d) return true;
            if (!(d instanceof L().PDFArray)) return false;
            for (let i = 0; i < d.size(); i++) {
                const v = d.lookup(i);
                const expect = i % 2 === 0 ? 0 : 1;
                if (!(v instanceof L().PDFNumber) || v.asNumber() !== expect) return false;
            }
            return true;
        } catch (e) { return false; }
    }

    /* Collect compressible images. */
    function scanImages(doc) {
        const smaskRefs = new Set();
        const all = [];
        for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
            if (!(obj instanceof L().PDFRawStream)) continue;
            const dict = obj.dict;
            let subtype;
            try { subtype = dict.lookup(N("Subtype")); } catch (e) { subtype = null; }
            if (!(subtype instanceof L().PDFName) || nameStr(subtype) !== "Image") continue;
            all.push({ ref, obj, dict });
            try {
                const sm = dict.get(N("SMask"));
                if (sm) smaskRefs.add(sm.toString());
                const mk = dict.get(N("Mask"));
                if (mk && mk instanceof L().PDFRef) smaskRefs.add(mk.toString());
            } catch (e) {}
        }

        const images = [];
        let totalImageBytes = 0;
        let skipped = 0;
        for (const { ref, obj, dict } of all) {
            const len = obj.contents.length;
            const w = numOf(dict, "Width") || 0;
            const h = numOf(dict, "Height") || 0;
            const filters = filtersOf(dict);
            const bpc = numOf(dict, "BitsPerComponent");
            let kind = null;
            if (filters.length === 1 && filters[0] === "DCTDecode") kind = "jpeg";
            else if (filters.length === 0) kind = "raw";
            else if (filters.length === 1 && filters[0] === "FlateDecode") kind = "flate";

            const cs = classifyColorSpace(dict);
            const ok = kind && cs && !hasMask(dict) && !isImageMask(dict) &&
                !smaskRefs.has(ref.toString()) &&
                len >= MIN_IMAGE_BYTES && w >= MIN_IMAGE_DIM && h >= MIN_IMAGE_DIM &&
                decodeArrayIsDefault(dict) &&
                (kind === "jpeg" ? (bpc === null || bpc === 8) : bpc === 8);

            if (!ok) { skipped++; continue; }
            images.push({ ref, stream: obj, dict, kind, cs, width: w, height: h, length: len });
            totalImageBytes += len;
        }
        return { images, totalImageBytes, skipped, total: all.length };
    }

    function stripMetadata(doc) {
        try {
            const infoRef = doc.context.trailerInfo.Info;
            if (infoRef) {
                doc.context.delete(infoRef);
                delete doc.context.trailerInfo.Info;
            }
        } catch (e) {}
        try { doc.catalog.delete(N("Metadata")); } catch (e) {}
        try { doc.catalog.delete(N("PieceInfo")); } catch (e) {}
        try {
            for (const page of doc.getPages()) {
                try { page.node.delete(N("Thumb")); } catch (e) {}
                try { page.node.delete(N("Metadata")); } catch (e) {}
                try { page.node.delete(N("PieceInfo")); } catch (e) {}
            }
        } catch (e) {}
    }

    async function loadDoc(bytes) {
        return L().PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
    }

    async function saveDoc(doc, strip) {
        if (strip) stripMetadata(doc);
        return doc.save({ useObjectStreams: true, updateMetadata: false, addDefaultPage: false });
    }

    /* ======================= Image decoding / encoding ======================= */
    function makeCanvas(w, h) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
    }

    function releaseCanvas(c) {
        if (c) { c.width = 0; c.height = 0; }
    }

    // Decode one image into a drawable source. Returns { src, width, height, close() } or null.
    async function decodeImage(img) {
        try {
            if (img.kind === "jpeg") {
                const blob = new Blob([img.stream.contents], { type: "image/jpeg" });
                const bmp = await createImageBitmap(blob);
                if (!bmp.width || !bmp.height) { bmp.close(); return null; }
                return { src: bmp, width: bmp.width, height: bmp.height, close() { try { bmp.close(); } catch (e) {} } };
            }
            let data;
            if (img.kind === "flate") {
                data = L().decodePDFRawStream(img.stream).decode();
            } else {
                data = img.stream.contents;
            }
            const w = img.width, h = img.height;
            const comps = img.cs === "gray" ? 1 : 3;
            if (!data || data.length < w * h * comps) return null;
            const rgba = new Uint8ClampedArray(w * h * 4);
            if (comps === 1) {
                for (let i = 0, j = 0; i < w * h; i++, j += 4) {
                    const g = data[i];
                    rgba[j] = g; rgba[j + 1] = g; rgba[j + 2] = g; rgba[j + 3] = 255;
                }
            } else {
                for (let i = 0, j = 0, k = 0; i < w * h; i++, j += 4, k += 3) {
                    rgba[j] = data[k]; rgba[j + 1] = data[k + 1]; rgba[j + 2] = data[k + 2]; rgba[j + 3] = 255;
                }
            }
            const canvas = makeCanvas(w, h);
            canvas.getContext("2d").putImageData(new ImageData(rgba, w, h), 0, 0);
            return { src: canvas, width: w, height: h, close() { releaseCanvas(canvas); } };
        } catch (e) {
            return null;
        }
    }

    function canvasToJpegBytes(canvas, quality) {
        return new Promise((resolve, reject) => {
            canvas.toBlob(async (blob) => {
                if (!blob) { reject(new Error("JPEG encoding failed")); return; }
                resolve(new Uint8Array(await blob.arrayBuffer()));
            }, "image/jpeg", quality);
        });
    }

    function toGrayscale(ctx, w, h) {
        const id = ctx.getImageData(0, 0, w, h);
        const d = id.data;
        for (let i = 0; i < d.length; i += 4) {
            const y = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 + 0.5) | 0;
            d[i] = y; d[i + 1] = y; d[i + 2] = y;
        }
        ctx.putImageData(id, 0, 0);
    }

    // Render a decoded source at the step's size and encode as JPEG. Never upscales.
    async function encodeAtStep(decoded, step, forceGray) {
        const gray = !!(step.grayscale || forceGray);
        const maxSide = Math.max(decoded.width, decoded.height);
        const scale = Math.min(1, step.maxDim / maxSide);
        const w = Math.max(1, Math.round(decoded.width * scale));
        const h = Math.max(1, Math.round(decoded.height * scale));
        const canvas = makeCanvas(w, h);
        try {
            const ctx = canvas.getContext("2d", { willReadFrequently: gray });
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, w, h);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(decoded.src, 0, 0, w, h);
            if (gray) toGrayscale(ctx, w, h);
            const bytes = await canvasToJpegBytes(canvas, step.quality);
            return { bytes, width: w, height: h, gray };
        } finally {
            releaseCanvas(canvas);
        }
    }

    function replaceImage(doc, img, enc) {
        const dict = img.dict;
        dict.set(N("Filter"), N("DCTDecode"));
        // Canvas toBlob("image/jpeg") always writes a 3-component YCbCr JPEG, even for gray
        // pixels, so the color space must stay /DeviceRGB (grayscale is baked into the pixels).
        dict.set(N("ColorSpace"), N("DeviceRGB"));
        dict.set(N("BitsPerComponent"), L().PDFNumber.of(8));
        dict.set(N("Width"), L().PDFNumber.of(enc.width));
        dict.set(N("Height"), L().PDFNumber.of(enc.height));
        dict.set(N("Length"), L().PDFNumber.of(enc.bytes.length));
        dict.delete(N("DecodeParms"));
        dict.delete(N("Decode"));
        doc.context.assign(img.ref, L().PDFRawStream.of(dict, enc.bytes));
    }

    function checkCancel(job) {
        if (job && job.cancelled) throw new CancelledError();
    }

    /* ======================= Image recompression passes ======================= */

    // Full pass at one ladder step on a fresh copy of the source.
    async function imagePass(srcBytes, step, opts, job, progress, span) {
        const doc = await loadDoc(srcBytes);
        const scan = scanImages(doc);
        const list = scan.images;
        for (let i = 0; i < list.length; i++) {
            checkCancel(job);
            progress(span.label + " image " + (i + 1) + " of " + list.length + "…", span.from + (span.to - span.from) * (i / Math.max(1, list.length)));
            const img = list[i];
            const decoded = await decodeImage(img);
            if (decoded) {
                try {
                    const enc = await encodeAtStep(decoded, step, opts.grayscale);
                    if (enc.bytes.length < img.length) replaceImage(doc, img, enc);
                } catch (e) {
                    // leave this image untouched
                } finally {
                    decoded.close();
                }
            }
            checkCancel(job);
            await yieldToUi();
        }
        checkCancel(job);
        progress("Saving PDF…", span.to);
        const out = await saveDoc(doc, opts.stripMetadata);
        await yieldToUi();
        return { bytes: out, imageCount: list.length };
    }

    // Sample the largest images at candidate steps; returns estimator step -> predicted size.
    async function buildEstimator(srcBytes, structuralBytes, opts, job, progress) {
        const doc = await loadDoc(srcBytes);
        const scan = scanImages(doc);
        const structuralLen = structuralBytes.length;
        if (scan.images.length === 0) {
            return { count: 0, skipped: scan.skipped, estimate: async () => structuralLen, close() {} };
        }
        const sorted = scan.images.slice().sort((a, b) => b.length - a.length);
        const sample = sorted.slice(0, Math.min(6, sorted.length));
        const sampleIn = sample.reduce((s, im) => s + im.length, 0);
        const totalImageBytes = scan.totalImageBytes;
        const nonImage = Math.max(0, structuralLen - totalImageBytes);
        const decodedSamples = [];
        for (let i = 0; i < sample.length; i++) {
            checkCancel(job);
            progress("Sampling quality… (image " + (i + 1) + " of " + sample.length + ")");
            decodedSamples.push(await decodeImage(sample[i]));
            await yieldToUi();
        }
        const cache = new Map();
        async function estimate(step) {
            const key = step.maxDim + "|" + step.quality + "|" + !!(step.grayscale || opts.grayscale);
            if (cache.has(key)) return cache.get(key);
            let out = 0;
            for (let i = 0; i < sample.length; i++) {
                checkCancel(job);
                const d = decodedSamples[i];
                if (!d) { out += sample[i].length; continue; }
                try {
                    const enc = await encodeAtStep(d, step, opts.grayscale);
                    out += Math.min(sample[i].length, enc.bytes.length);
                } catch (e) {
                    out += sample[i].length;
                }
                await yieldToUi();
            }
            const predicted = nonImage + out * (totalImageBytes / Math.max(1, sampleIn));
            cache.set(key, predicted);
            return predicted;
        }
        return {
            count: scan.images.length,
            skipped: scan.skipped,
            estimate,
            close() { decodedSamples.forEach((d) => d && d.close()); }
        };
    }

    // Binary-search a ladder for the highest-quality step predicted <= goal. -1 if none.
    async function chooseStep(ladder, estimate, goal) {
        let lo = 0, hi = ladder.length - 1, best = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const p = await estimate(ladder[mid]);
            if (p <= goal) { best = mid; hi = mid - 1; }
            else lo = mid + 1;
        }
        return best;
    }

    function stepDown(idx, last, target, actual) {
        const ratio = target / Math.max(1, actual);
        const jump = ratio < 0.6 ? 3 : ratio < 0.85 ? 2 : 1;
        return Math.min(last, idx + jump);
    }

    /* ======================= Flatten pages to images (PDF.js) ======================= */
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

    async function renderPageJpeg(pdfjsDoc, pageIndex, step, forceGray) {
        const page = await pdfjsDoc.getPage(pageIndex + 1);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: step.dpi / 72 });
        const w = Math.max(1, Math.floor(viewport.width));
        const h = Math.max(1, Math.floor(viewport.height));
        const gray = !!(step.grayscale || forceGray);
        const canvas = makeCanvas(w, h);
        try {
            const ctx = canvas.getContext("2d", { willReadFrequently: gray });
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, w, h);
            await page.render({ canvasContext: ctx, viewport, background: "#FFFFFF" }).promise;
            if (gray) toGrayscale(ctx, w, h);
            const bytes = await canvasToJpegBytes(canvas, step.quality);
            return { bytes, ptW: base.width, ptH: base.height };
        } finally {
            releaseCanvas(canvas);
            try { page.cleanup(); } catch (e) {}
        }
    }

    async function flattenPass(pdfjsDoc, pageCount, step, opts, job, progress, span) {
        const out = await L().PDFDocument.create();
        for (let k = 0; k < pageCount; k++) {
            checkCancel(job);
            progress(span.label + " page " + (k + 1) + " of " + pageCount + "…", span.from + (span.to - span.from) * (k / Math.max(1, pageCount)));
            const r = await renderPageJpeg(pdfjsDoc, k, step, opts.grayscale);
            const img = await out.embedJpg(r.bytes);
            const p = out.addPage([r.ptW, r.ptH]);
            p.drawImage(img, { x: 0, y: 0, width: r.ptW, height: r.ptH });
            checkCancel(job);
            await yieldToUi();
        }
        checkCancel(job);
        progress("Saving PDF…", span.to);
        const bytes = await out.save({ useObjectStreams: true, updateMetadata: !opts.stripMetadata, addDefaultPage: false });
        await yieldToUi();
        return bytes;
    }

    async function flattenEstimateFactory(pdfjsDoc, pageCount, opts, job, progress) {
        const n = Math.min(pageCount, pageCount >= 5 ? 5 : 3);
        const picks = [];
        for (let i = 0; i < n; i++) picks.push(Math.min(pageCount - 1, Math.floor((i + 0.5) * pageCount / n)));
        const unique = [...new Set(picks)];
        const cache = new Map();
        return async function estimate(step) {
            const key = step.dpi + "|" + step.quality + "|" + !!(step.grayscale || opts.grayscale);
            if (cache.has(key)) return cache.get(key);
            let sum = 0;
            for (let k = 0; k < unique.length; k++) {
                checkCancel(job);
                progress("Sampling quality… (page " + (k + 1) + " of " + unique.length + ")");
                const r = await renderPageJpeg(pdfjsDoc, unique[k], step, opts.grayscale);
                sum += r.bytes.length;
                await yieldToUi();
            }
            const predicted = (sum / unique.length) * pageCount + 1500 + 220 * pageCount;
            cache.set(key, predicted);
            return predicted;
        };
    }

    /* ======================= Orchestration ======================= */
    async function compress(srcBytes, settings, job, progress) {
        job = job || { cancelled: false };
        progress = progress || function () {};
        const opts = { grayscale: !!settings.grayscale, stripMetadata: !!settings.stripMetadata };
        const originalSize = srcBytes.length;

        progress("Analyzing…", 0.02);
        let doc;
        try {
            doc = await loadDoc(srcBytes);
        } catch (e) {
            const msg = String(e && e.message ? e.message : e);
            if (/encrypt/i.test(msg)) throw new Error("This PDF is password-protected. Remove the password before compressing.");
            throw new Error("Could not read this PDF: " + msg);
        }
        const pageCount = doc.getPageCount();
        const initialScan = scanImages(doc);
        doc = null;

        progress("Optimizing PDF structure…", 0.06);
        const structuralDoc = await loadDoc(srcBytes);
        let structural = await saveDoc(structuralDoc, opts.stripMetadata);
        await yieldToUi();
        checkCancel(job);

        const result = {
            bytes: structural,
            method: "structural",
            step: null,
            flatten: false,
            reachedTarget: true,
            pageCount,
            imageCount: initialScan.images.length,
            skippedImages: initialScan.skipped
        };

        const isTarget = settings.mode === "target";
        const target = isTarget ? settings.targetBytes : Infinity;
        const losslessOnly = !isTarget && settings.preset === "lossless";

        // Structural pass already small enough (or Lossless preset): stop here.
        if ((isTarget && structural.length <= target) || losslessOnly) {
            if (structural.length >= originalSize && !opts.stripMetadata) { result.bytes = srcBytes; result.method = "none"; }
            else if (structural.length >= originalSize) { result.bytes = srcBytes; result.method = "none"; }
            progress("Done", 1);
            return result;
        }

        let best = structural.length < originalSize
            ? { bytes: structural, step: null, method: "structural", flatten: false }
            : { bytes: srcBytes, step: null, method: "none", flatten: false };
        structural = null;

        /* ---- Text-preserving image recompression (always tried first) ---- */
        if (initialScan.images.length > 0) {
            if (!isTarget) {
                const idx = PRESETS[settings.preset] != null ? PRESETS[settings.preset] : 5;
                const step = IMAGE_LADDER[idx];
                const pass = await imagePass(srcBytes, step, opts, job, progress, { label: "Compressing", from: 0.1, to: 0.9 });
                if (pass.bytes.length < best.bytes.length) best = { bytes: pass.bytes, step, method: "images", flatten: false };
            } else {
                progress("Sampling quality…", 0.1);
                const est = await buildEstimator(srcBytes, best.bytes, opts, job, (t) => progress(t, 0.1));
                try {
                    let idx = await chooseStep(IMAGE_LADDER, est.estimate, target * TARGET_HEADROOM);
                    if (idx < 0) idx = IMAGE_LADDER.length - 1;
                    let corrections = 0;
                    let spanFrom = 0.2;
                    while (true) {
                        const step = IMAGE_LADDER[idx];
                        const pass = await imagePass(srcBytes, step, opts, job, progress, { label: "Compressing", from: spanFrom, to: Math.min(0.95, spanFrom + 0.25) });
                        if (pass.bytes.length < best.bytes.length) best = { bytes: pass.bytes, step, method: "images", flatten: false };
                        if (pass.bytes.length <= target) break;
                        if (corrections >= MAX_CORRECTIONS || idx >= IMAGE_LADDER.length - 1) break;
                        corrections++;
                        idx = stepDown(idx, IMAGE_LADDER.length - 1, target, pass.bytes.length);
                        spanFrom = Math.min(0.9, spanFrom + 0.25);
                        progress("Adjusting quality…", spanFrom);
                    }
                } finally {
                    est.close();
                }
            }
        } else if (opts.grayscale) {
            // nothing to recolor
        }

        /* ---- Opt-in flatten (used when requested; in Target mode only if still above target) ---- */
        const needFlatten = settings.flatten && (isTarget ? best.bytes.length > target : !(settings.preset === "lossless"));
        if (needFlatten) {
            progress("Loading PDF renderer…", 0.12);
            const pdfjsLib = await loadPdfJs();
            const task = pdfjsLib.getDocument({ data: srcBytes.slice(0) });
            const pdfjsDoc = await task.promise;
            try {
                const pc = pdfjsDoc.numPages;
                if (!isTarget) {
                    const idx = PRESETS[settings.preset] != null ? PRESETS[settings.preset] : 4;
                    const step = FLATTEN_LADDER[Math.min(idx, FLATTEN_LADDER.length - 1)];
                    const out = await flattenPass(pdfjsDoc, pc, step, opts, job, progress, { label: "Flattening", from: 0.15, to: 0.95 });
                    if (out.length < best.bytes.length) best = { bytes: out, step, method: "flatten", flatten: true };
                } else {
                    const est = await flattenEstimateFactory(pdfjsDoc, pc, opts, job, (t) => progress(t, 0.15));
                    let idx = await chooseStep(FLATTEN_LADDER, est, target * TARGET_HEADROOM);
                    if (idx < 0) idx = FLATTEN_LADDER.length - 1;
                    let corrections = 0;
                    let spanFrom = 0.25;
                    while (true) {
                        const step = FLATTEN_LADDER[idx];
                        const out = await flattenPass(pdfjsDoc, pc, step, opts, job, progress, { label: "Flattening", from: spanFrom, to: Math.min(0.95, spanFrom + 0.25) });
                        if (out.length <= target) {
                            best = { bytes: out, step, method: "flatten", flatten: true };
                            break;
                        }
                        if (out.length < best.bytes.length) best = { bytes: out, step, method: "flatten", flatten: true };
                        if (corrections >= MAX_CORRECTIONS || idx >= FLATTEN_LADDER.length - 1) break;
                        corrections++;
                        idx = stepDown(idx, FLATTEN_LADDER.length - 1, target, out.length);
                        spanFrom = Math.min(0.9, spanFrom + 0.25);
                        progress("Adjusting quality…", spanFrom);
                    }
                }
            } finally {
                try { await pdfjsDoc.destroy(); } catch (e) {}
            }
        }

        result.bytes = best.bytes;
        result.step = best.step;
        result.method = best.method;
        result.flatten = best.flatten;
        if (opts.grayscale && result.step) result.step = Object.assign({}, result.step, { grayscale: true });
        result.reachedTarget = !isTarget || best.bytes.length <= target;
        progress("Done", 1);
        return result;
    }

    /* ======================= Run from UI ======================= */
    async function runCompression() {
        if (ui.busy || ui.confirming) return;
        if (!ui.source || !ui.source.bytes) {
            $("cmpInputError").textContent = "Open a PDF first, or pick one from disk.";
            return;
        }
        const settings = {
            mode: ui.mode,
            preset: ui.preset,
            grayscale: $("cmpGrayscale").checked,
            stripMetadata: $("cmpStripMeta").checked,
            flatten: $("cmpFlatten").checked
        };
        if (ui.mode === "target") {
            const t = readTargetBytes();
            if (!t) {
                $("cmpInputError").textContent = "Enter a target size in MB greater than 0.";
                return;
            }
            settings.targetBytes = t;
        }

        if (typeof window.confirmLargeJob === "function") {
            ui.confirming = true;
            let pages = 0;
            try {
                if (window.PDFLib) {
                    const d = await PDFLib.PDFDocument.load(ui.source.bytes.slice(0), { ignoreEncryption: true, updateMetadata: false });
                    pages = d.getPageCount();
                }
            } catch (e) { pages = 0; }
            const proceed = await window.confirmLargeJob({
                action: "compress", fileBytes: ui.source.bytes.length, pageCount: pages,
                detail: "Compressing " + (ui.source.name || "this document") + "."
            });
            ui.confirming = false;
            if (!proceed) return;
        }

        resetViews();
        setBusy(true);
        $("cmpProgress").hidden = false;
        $("btnCompressRun").hidden = true;
        setProgress("Analyzing…", 0);
        const job = { cancelled: false };
        ui.job = job;
        const started = performance.now();

        let lastFraction = 0;
        const progress = (text, fraction) => {
            if (job.cancelled) return;
            if (typeof fraction === "number") lastFraction = Math.max(lastFraction, fraction);
            setProgress(text, lastFraction);
        };

        try {
            const res = await compress(ui.source.bytes, settings, job, progress);
            checkCancel(job);
            const elapsed = (performance.now() - started) / 1000;
            setProgress("Done", 1);
            await deliverResult(res, settings, elapsed);
        } catch (err) {
            $("cmpProgress").hidden = true;
            $("btnCompressRun").hidden = false;
            if (err && err.cancelled) {
                toast("info", "Compression cancelled", "No changes were made.");
            } else {
                console.error("[Compress]", err);
                $("cmpInputError").textContent = String(err && err.message ? err.message : err);
                toast("error", "Compression failed", String(err && err.message ? err.message : err));
            }
        } finally {
            ui.job = null;
            setBusy(false);
        }
    }

    async function deliverResult(res, settings, elapsed) {
        const src = ui.source;
        const before = src.bytes.length;
        const after = res.bytes.length;
        const name = compressedName(src.name);
        const blob = new Blob([res.bytes], { type: "application/pdf" });
        ui.result = { bytes: res.bytes, name, blob };

        const savedPct = before > 0 ? (1 - after / before) * 100 : 0;
        const isTarget = settings.mode === "target";
        const missed = isTarget && !res.reachedTarget;

        let addedToList = false;
        let note = "";
        const canList = after <= LIST_LIMIT_BYTES && !src.fromDisk && typeof PDF !== "undefined" && PageUI;
        if (canList) {
            try {
                const pdf = new PDF();
                pdf.UUID = crypto.randomUUID();
                pdf.SessionId = PageUI.SessionId;
                pdf.Name = name;
                pdf.FileSize = after;
                pdf.Base64Url = PdfMaster.BytesToDataUrl(res.bytes);
                pdf.Base64Size = pdf.Base64Url.length;
                pdf.PageCount = res.pageCount;
                const carrier = new PdfCarrier();
                carrier.SessionId = PageUI.SessionId;
                carrier.PdfList.push(pdf);
                addedToList = await PageUI.CheckPdfCarrier_ThenLoad(carrier);
            } catch (e) {
                console.error("[Compress] Could not add result to document list", e);
            }
        }
        if (addedToList) {
            note = "Added <b>" + escapeHtml(name) + "</b> to your documents — open it to check, save, or share it.";
        } else {
            downloadBlob(blob, name);
            note = src.fromDisk
                ? "Downloaded <b>" + escapeHtml(name) + "</b> directly (files picked from disk skip the document list to save memory)."
                : "The result is large, so <b>" + escapeHtml(name) + "</b> was downloaded directly instead of being added to your documents.";
        }

        let explain = "";
        if (missed) {
            if (res.flatten) {
                explain = "Smallest size reached (" + formatSize(after) + ") — even flattened pages at the lowest quality are above " + formatSize(settings.targetBytes) + ". Try a larger target or Grayscale.";
            } else {
                explain = "Smallest lossless-text size reached (" + formatSize(after) + ") — remaining size is mostly vector/text or non-recompressible streams. Try enabling 'Flatten pages to images' for smaller files.";
            }
        } else if (res.method === "none") {
            explain = "This PDF was already optimized — no smaller version was produced.";
        } else if (isTarget && res.method === "structural") {
            explain = "Reached with lossless structural optimization only — image quality unchanged.";
        }
        if (res.flatten) explain += (explain ? " " : "") + "Pages were flattened to images, so text is no longer selectable.";
        if (res.skippedImages > 0 && !res.flatten && res.method !== "structural") explain += (explain ? " " : "") + res.skippedImages + " image" + (res.skippedImages === 1 ? " was" : "s were") + " left untouched to preserve transparency or unsupported formats.";

        const box = $("cmpResult");
        box.className = "cmp-result" + (missed ? " warn" : "");
        box.innerHTML =
            "<h3><svg class=\"i\"><use href=\"#" + (missed ? "i-alert" : "i-check") + "\"/></svg>" + (missed ? "Target not fully reached" : "Compression complete") + "</h3>" +
            "<div class=\"cmp-sizes\"><span class=\"before\">" + formatSize(before) + "</span><span class=\"arrow\">→</span><span class=\"after\">" + formatSize(after) + "</span>" +
            "<span class=\"saved\">" + (savedPct >= 0 ? savedPct.toFixed(1) + "% smaller" : Math.abs(savedPct).toFixed(1) + "% larger") + "</span></div>" +
            "<dl>" +
            "<dt>Mode</dt><dd>" + (isTarget ? "Target under " + formatSize(settings.targetBytes) : "Preset: " + settings.preset.charAt(0).toUpperCase() + settings.preset.slice(1)) + "</dd>" +
            "<dt>Quality used</dt><dd>" + escapeHtml(describeStep(res.step, res.flatten)) + "</dd>" +
            "<dt>Time</dt><dd>" + elapsed.toFixed(1) + " s</dd>" +
            "</dl>" +
            "<p>" + note + "</p>" +
            (explain ? "<p>" + escapeHtml(explain) + "</p>" : "");
        box.hidden = false;
        box.dataset.before = String(before);
        box.dataset.after = String(after);
        box.dataset.method = res.method;
        box.dataset.reached = String(!missed);
        $("cmpProgress").hidden = true;
        $("btnCompressDownload").hidden = false;
        $("btnCompressAgain").hidden = false;
        $("btnCompressCancel").textContent = "Close";

        toast(missed ? "warning" : "success", missed ? "Compressed as far as possible" : "Compressed " + formatSize(before) + " → " + formatSize(after), name);
    }

    /* ======================= Open ======================= */
    async function open() {
        buildModal();
        let src = null;
        try {
            if (PageUI && PageUI.PdfViewerSource) {
                let uuid = PageUI.ActiveUUID;
                if (!uuid && PageUI.ActiveFiles && PageUI.ActiveFiles.length) uuid = PageUI.ActiveFiles[0].dataset.uuid;
                const pdf = uuid ? await PDFMaster.GetPdfFromUUID(uuid) : null;
                const rec = pdf && pdf.Base64Url ? pdf : PageUI.PdfViewerSource;
                if (rec && rec.Base64Url) {
                    const nm = (typeof PdfName !== "undefined" ? PdfName.WithExtension(rec.Name) : rec.Name) || "Document.pdf";
                    src = { name: nm, bytes: PdfMaster.DataUrlToBytes(rec.Base64Url), fromDisk: false };
                }
            }
        } catch (e) {
            console.error("[Compress] Could not read active document", e);
        }
        ui.source = src;
        showSource();
        resetViews();
        setBusy(false);
        openModalEl();
    }

    window.PdfCompress = { Open: open, compress, IMAGE_LADDER, FLATTEN_LADDER };
})();
