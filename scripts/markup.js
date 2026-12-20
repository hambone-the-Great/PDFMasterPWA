/*
 * PDF Master PWA — Markup Studio (v1)
 *
 * Self-contained, zero-dependency markup workspace that lazy-loads self-hosted
 * Mozilla PDF.js (/vendor/pdfjs/) only when opened and burns highlights,
 * underlines, freehand pen strokes, arrows, boxes, circles, and text callouts
 * directly into the PDF bytes using pdf-lib.
 */
(function () {
    "use strict";

    const PDFJS_SRC = "/vendor/pdfjs/pdf.min.js";
    const PDFJS_WORKER_SRC = "/vendor/pdfjs/pdf.worker.min.js";
    const MAX_DPR = 2;
    const MIN_ZOOM = 50;
    const MAX_ZOOM = 250;
    const ZOOM_STEP = 25;

    const COLORS = [
        { hex: "#FACC15", name: "Yellow" },
        { hex: "#E11D48", name: "Crimson" },
        { hex: "#3B82F6", name: "Blue" },
        { hex: "#10B981", name: "Green" },
        { hex: "#111827", name: "Black" },
        { hex: "#FFFFFF", name: "White" },
    ];

    const SIZES = {
        S: { strokePt: 1.75, fontPt: 12 },
        M: { strokePt: 3.0,  fontPt: 16 },
        L: { strokePt: 5.5,  fontPt: 24 },
    };

    const TOOLS = [
        {
            id: "pan",
            label: "Pan",
            title: "Pan & scroll pages (no drawing)",
            svg: '<path d="M18 11V6a2 2 0 0 0-4 0v4"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10V5a2 2 0 0 0-4 0v9"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2a8 8 0 0 1-6.5-3.4l-2.6-3.7a1.8 1.8 0 0 1 2.9-2.1L6 15"/>',
        },
        {
            id: "highlight",
            label: "Highlight",
            title: "Drag a translucent highlight",
            svg: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
        },
        {
            id: "underline",
            label: "Underline",
            title: "Drag an underline (hold Shift for horizontal)",
            svg: '<path d="M6 4v6a6 6 0 0 0 12 0V4"/><line x1="4" y1="20" x2="20" y2="20"/>',
        },
        {
            id: "pen",
            label: "Pen",
            title: "Freehand pen stroke",
            svg: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        },
        {
            id: "arrow",
            label: "Arrow",
            title: "Drag an arrow",
            svg: '<line x1="5" y1="19" x2="19" y2="5"/><polyline points="10 5 19 5 19 14"/>',
        },
        {
            id: "box",
            label: "Box",
            title: "Drag a rectangle outline",
            svg: '<rect x="3" y="5" width="18" height="14" rx="1.5"/>',
        },
        {
            id: "circle",
            label: "Circle",
            title: "Drag a circle or oval outline",
            svg: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
        },
        {
            id: "text",
            label: "Text",
            title: "Click anywhere to add text (drag existing text to move)",
            svg: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
        },
    ];

    /* ---------------- Helpers ---------------- */

    function Toast(type, title, detail) {
        if (typeof window.NotifyToast === "function") {
            window.NotifyToast(type, title, detail || "");
        } else {
            console.log("[Markup]", type, title, detail || "");
        }
    }

    function LoadPdfJsFallback() {
        if (window.MobilePdfViewer && typeof window.MobilePdfViewer.LoadPdfJs === "function") {
            return window.MobilePdfViewer.LoadPdfJs();
        }
        if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
        return new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = PDFJS_SRC;
            s.async = true;
            s.onload = () => {
                if (!window.pdfjsLib) {
                    reject(new Error("PDF.js loaded but pdfjsLib is missing."));
                    return;
                }
                try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_SRC; } catch (e) {}
                resolve(window.pdfjsLib);
            };
            s.onerror = () => {
                s.remove();
                reject(new Error("Could not load the PDF rendering library."));
            };
            document.head.appendChild(s);
        });
    }

    function DecodeBase64Url(dataUrl) {
        const b64 = dataUrl.includes(",") ? dataUrl.substring(dataUrl.indexOf(",") + 1) : dataUrl;
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    async function GetPdfBytes(pdf) {
        if (pdf && pdf.Base64Url) return DecodeBase64Url(pdf.Base64Url);
        if (pdf && pdf.BlobUrl) {
            const res = await fetch(pdf.BlobUrl);
            return new Uint8Array(await res.arrayBuffer());
        }
        throw new Error("No PDF data available.");
    }

    function HexToRgb01(hex) {
        const clean = String(hex || "#E11D48").replace("#", "");
        const n = parseInt(clean.length === 3
            ? clean.split("").map((c) => c + c).join("")
            : clean, 16);
        return {
            r: ((n >> 16) & 255) / 255,
            g: ((n >> 8) & 255) / 255,
            b: (n & 255) / 255,
        };
    }

    function HexToRgba(hex, alpha) {
        const c = HexToRgb01(hex);
        return "rgba(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + "," + alpha + ")";
    }

    function SanitizeWinAnsi(text) {
        return String(text || "")
            .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
            .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
            .replace(/[\u2013\u2014\u2212]/g, "-")
            .replace(/\u2026/g, "...")
            .replace(/\u00A0/g, " ")
            .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
    }

    function Clamp01(v) {
        return v < 0 ? 0 : (v > 1 ? 1 : v);
    }

    function CloneItems(arr) {
        return arr.map((it) => {
            if (it.points) return Object.assign({}, it, { points: it.points.map((p) => ({ x: p.x, y: p.y })) });
            return Object.assign({}, it);
        });
    }

    function IsPasswordError(err) {
        if (!err) return false;
        if (err.name === "PasswordException") return true;
        const msg = String(err.message || err);
        return /password|encrypt/i.test(msg);
    }

    /* ---------------- Studio State ---------------- */

    let state = null;
    let overlayEl = null;

    function EnsureOverlayDom() {
        if (overlayEl) return overlayEl;

        const el = document.createElement("div");
        el.id = "markupStudioOverlay";
        el.className = "mk-overlay";
        el.setAttribute("role", "dialog");
        el.setAttribute("aria-modal", "true");
        el.setAttribute("aria-label", "PDF Markup Studio");
        el.hidden = true;

        const toolsHtml = TOOLS.map((t) =>
            '<button type="button" class="mk-tool" data-mk-tool="' + t.id + '" title="' + t.title + '" aria-pressed="false">' +
            '<svg viewBox="0 0 24 24">' + t.svg + '</svg><span>' + t.label + '</span></button>'
        ).join("");

        const swatchesHtml = COLORS.map((c) =>
            '<button type="button" class="mk-swatch" data-mk-color="' + c.hex + '" title="' + c.name + '" aria-label="' + c.name + '" style="background:' + c.hex + '"></button>'
        ).join("");

        const sizesHtml = ["S", "M", "L"].map((s) =>
            '<button type="button" class="mk-size" data-mk-size="' + s + '" title="Size ' + s + '">' + s + '</button>'
        ).join("");

        el.innerHTML =
            '<div class="mk-header">' +
              '<div class="mk-title-wrap">' +
                '<span class="mk-badge">Markup</span>' +
                '<span class="mk-doc-name" id="mkDocName"></span>' +
              '</div>' +
              '<div class="mk-actions">' +
                '<button type="button" class="mk-btn mk-btn-icon" id="mkUndo" title="Undo (Ctrl+Z)" aria-label="Undo" disabled>' +
                  '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>' +
                '</button>' +
                '<button type="button" class="mk-btn mk-btn-icon" id="mkRedo" title="Redo (Ctrl+Y)" aria-label="Redo" disabled>' +
                  '<svg viewBox="0 0 24 24"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>' +
                '</button>' +
                '<button type="button" class="mk-btn mk-btn-danger" id="mkClear" title="Clear all markups" disabled>' +
                  '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M9 7V4h6v3"/></svg>' +
                  '<span class="mk-btn-label-sm">Clear</span>' +
                '</button>' +
                '<button type="button" class="mk-btn" id="mkCancel">Cancel</button>' +
                '<button type="button" class="mk-btn mk-btn-primary" id="mkApply">' +
                  '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>Apply</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="mk-toolbar" role="toolbar" aria-label="Markup tools">' +
              '<div class="mk-group" id="mkToolGroup">' + toolsHtml + '</div>' +
              '<div class="mk-sep" aria-hidden="true"></div>' +
              '<div class="mk-swatches" id="mkSwatchGroup" role="group" aria-label="Color">' + swatchesHtml + '</div>' +
              '<div class="mk-sep" aria-hidden="true"></div>' +
              '<div class="mk-sizes" id="mkSizeGroup" role="group" aria-label="Stroke and text size">' + sizesHtml + '</div>' +
            '</div>' +
            '<div class="mk-stage" id="mkStage">' +
              '<div class="mk-pages" id="mkPages"></div>' +
            '</div>' +
            '<div class="mk-floatbar" id="mkFloatbar">' +
              '<span id="mkPagePill">Page 1 of 1</span>' +
              '<span class="mk-float-sep" aria-hidden="true"></span>' +
              '<button type="button" id="mkZoomOut" title="Zoom out" aria-label="Zoom out">&minus;</button>' +
              '<button type="button" id="mkZoomFit" title="Fit width">Fit</button>' +
              '<button type="button" id="mkZoomIn" title="Zoom in" aria-label="Zoom in">+</button>' +
              '<span class="mk-float-sep" aria-hidden="true"></span>' +
              '<span class="mk-count-pill" id="mkCountPill">0 marks</span>' +
            '</div>';

        document.body.appendChild(el);
        overlayEl = el;
        BindStaticEvents(el);
        return el;
    }

    function BindStaticEvents(el) {
        el.querySelector("#mkToolGroup").addEventListener("click", (e) => {
            const btn = e.target.closest("[data-mk-tool]");
            if (!btn || !state) return;
            CommitActiveTextEditor();
            SetTool(btn.dataset.mkTool);
        });

        el.querySelector("#mkSwatchGroup").addEventListener("click", (e) => {
            const btn = e.target.closest("[data-mk-color]");
            if (!btn || !state) return;
            SetColor(btn.dataset.mkColor);
        });

        el.querySelector("#mkSizeGroup").addEventListener("click", (e) => {
            const btn = e.target.closest("[data-mk-size]");
            if (!btn || !state) return;
            SetSize(btn.dataset.mkSize);
        });

        el.querySelector("#mkUndo").addEventListener("click", () => Undo());
        el.querySelector("#mkRedo").addEventListener("click", () => Redo());
        el.querySelector("#mkClear").addEventListener("click", () => ClearAll());
        el.querySelector("#mkCancel").addEventListener("click", () => CloseStudio(false));
        el.querySelector("#mkApply").addEventListener("click", () => ApplyMarkups());

        el.querySelector("#mkZoomOut").addEventListener("click", () => AdjustZoom(-ZOOM_STEP));
        el.querySelector("#mkZoomIn").addEventListener("click", () => AdjustZoom(ZOOM_STEP));
        el.querySelector("#mkZoomFit").addEventListener("click", () => SetFitZoom());

        el.querySelector("#mkStage").addEventListener("scroll", () => UpdatePageIndicator(), { passive: true });
    }

    /* ---------------- Tool / Color / Size Selection ---------------- */

    function SetTool(toolId) {
        if (!state) return;
        state.tool = toolId;
        state.color = toolId === "highlight" ? state.highlightColor : state.inkColor;
        overlayEl.setAttribute("data-tool", toolId);
        SyncToolbarUI();
    }

    function SetColor(hex) {
        if (!state) return;
        state.color = hex;
        if (state.tool === "highlight") state.highlightColor = hex;
        else state.inkColor = hex;
        if (state.textEditor) {
            state.textEditor.input.style.color = hex;
            state.textEditor.input.classList.toggle("is-light-ink", hex.toUpperCase() === "#FFFFFF" || hex.toUpperCase() === "#FACC15");
        }
        SyncToolbarUI();
    }

    function SetSize(sizeKey) {
        if (!state || !SIZES[sizeKey]) return;
        state.size = sizeKey;
        if (state.textEditor) {
            const p = state.pages[state.textEditor.pageIndex];
            const scale = p ? p.cssWidth / p.baseViewport.width : 1;
            state.textEditor.input.style.fontSize = Math.max(10, Math.round(SIZES[sizeKey].fontPt * scale)) + "px";
        }
        SyncToolbarUI();
    }

    function SyncToolbarUI() {
        if (!state || !overlayEl) return;
        overlayEl.querySelectorAll("[data-mk-tool]").forEach((b) => {
            const active = b.dataset.mkTool === state.tool;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", active ? "true" : "false");
        });
        overlayEl.querySelectorAll("[data-mk-color]").forEach((b) => {
            b.classList.toggle("is-active", b.dataset.mkColor.toUpperCase() === state.color.toUpperCase());
        });
        overlayEl.querySelectorAll("[data-mk-size]").forEach((b) => {
            b.classList.toggle("is-active", b.dataset.mkSize === state.size);
        });

        overlayEl.querySelector("#mkUndo").disabled = state.undoStack.length === 0;
        overlayEl.querySelector("#mkRedo").disabled = state.redoStack.length === 0;
        overlayEl.querySelector("#mkClear").disabled = state.items.length === 0;

        const n = state.items.length;
        overlayEl.querySelector("#mkCountPill").textContent = n === 1 ? "1 mark" : (n + " marks");

        const zoomBtn = overlayEl.querySelector("#mkZoomFit");
        if (zoomBtn) {
            zoomBtn.textContent = state.zoomMode === "fit" ? "Fit" : (state.zoomPct + "%");
        }
    }

    /* ---------------- History (Undo / Redo / Clear) ---------------- */

    function PushHistory() {
        if (!state) return;
        state.undoStack.push(CloneItems(state.items));
        if (state.undoStack.length > 80) state.undoStack.shift();
        state.redoStack = [];
    }

    function Undo() {
        if (!state || state.undoStack.length === 0) return;
        CommitActiveTextEditor();
        state.redoStack.push(CloneItems(state.items));
        state.items = state.undoStack.pop();
        RedrawAllOverlays();
        SyncToolbarUI();
    }

    function Redo() {
        if (!state || state.redoStack.length === 0) return;
        CommitActiveTextEditor();
        state.undoStack.push(CloneItems(state.items));
        state.items = state.redoStack.pop();
        RedrawAllOverlays();
        SyncToolbarUI();
    }

    function ClearAll() {
        if (!state || state.items.length === 0) return;
        CommitActiveTextEditor();
        PushHistory();
        state.items = [];
        RedrawAllOverlays();
        SyncToolbarUI();
    }

    /* ---------------- Zoom & Layout ---------------- */

    function ComputeFitScale(pageRec) {
        const stage = overlayEl.querySelector("#mkStage");
        const availW = Math.max(260, (stage ? stage.clientWidth : window.innerWidth) - (window.innerWidth < 760 ? 20 : 48));
        const maxDesk = window.innerWidth < 760 ? availW : Math.min(availW, 920);
        return maxDesk / pageRec.baseViewport.width;
    }

    function GetPageScale(pageRec) {
        const fit = ComputeFitScale(pageRec);
        if (state.zoomMode === "fit") return fit;
        return fit * (state.zoomPct / 100);
    }

    function AdjustZoom(delta) {
        if (!state) return;
        CommitActiveTextEditor();
        const base = state.zoomMode === "fit" ? 100 : state.zoomPct;
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, base + delta));
        state.zoomMode = "pct";
        state.zoomPct = next;
        SyncToolbarUI();
        RenderAllPages();
    }

    function SetFitZoom() {
        if (!state) return;
        CommitActiveTextEditor();
        state.zoomMode = "fit";
        state.zoomPct = 100;
        SyncToolbarUI();
        RenderAllPages();
    }

    async function RenderAllPages() {
        if (!state || !state.pdfDoc) return;
        const token = ++state.renderToken;
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

        for (let i = 0; i < state.pages.length; i++) {
            if (!state || state.renderToken !== token) return;
            const rec = state.pages[i];
            const scale = GetPageScale(rec);
            const cssW = Math.max(100, Math.round(rec.baseViewport.width * scale));
            const cssH = Math.max(100, Math.round(rec.baseViewport.height * scale));
            rec.cssWidth = cssW;
            rec.cssHeight = cssH;
            rec.scale = scale;

            rec.wrapEl.style.width = cssW + "px";
            rec.wrapEl.style.height = cssH + "px";

            // Configure draw canvas immediately so markups stay crisp
            rec.drawCanvas.width = Math.round(cssW * dpr);
            rec.drawCanvas.height = Math.round(cssH * dpr);
            RedrawPageOverlay(i);

            // Render PDF page canvas
            const renderViewport = rec.pdfPage.getViewport({ scale: scale * dpr });
            rec.pdfCanvas.width = Math.round(renderViewport.width);
            rec.pdfCanvas.height = Math.round(renderViewport.height);
            const ctx = rec.pdfCanvas.getContext("2d", { alpha: false });
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, rec.pdfCanvas.width, rec.pdfCanvas.height);

            if (rec.renderTask) {
                try { rec.renderTask.cancel(); } catch (e) {}
            }
            const task = rec.pdfPage.render({ canvasContext: ctx, viewport: renderViewport });
            rec.renderTask = task;
            try {
                await task.promise;
            } catch (err) {
                if (err && err.name === "RenderingCancelledException") continue;
                throw err;
            }
        }
        UpdatePageIndicator();
    }

    function UpdatePageIndicator() {
        if (!state || !overlayEl || state.pages.length === 0) return;
        const stage = overlayEl.querySelector("#mkStage");
        if (!stage) return;
        const midY = stage.scrollTop + stage.clientHeight * 0.35;
        let current = 1;
        for (let i = 0; i < state.pages.length; i++) {
            const top = state.pages[i].wrapEl.offsetTop;
            if (top <= midY) current = i + 1;
        }
        const pill = overlayEl.querySelector("#mkPagePill");
        if (pill) pill.textContent = "Page " + current + " of " + state.pages.length;
    }

    /* ---------------- Canvas Drawing (Preview & Committed) ---------------- */

    function RedrawAllOverlays() {
        if (!state) return;
        for (let i = 0; i < state.pages.length; i++) RedrawPageOverlay(i);
    }

    function RedrawPageOverlay(pageIndex) {
        if (!state) return;
        const rec = state.pages[pageIndex];
        if (!rec) return;
        const canvas = rec.drawCanvas;
        const ctx = canvas.getContext("2d");
        const dpr = canvas.width / Math.max(1, rec.cssWidth);

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.scale(dpr, dpr);

        for (let i = 0; i < state.items.length; i++) {
            if (state.items[i].pageIndex === pageIndex) {
                DrawItemOnCanvas(ctx, state.items[i], rec);
            }
        }
        if (state.draft && state.draft.pageIndex === pageIndex) {
            DrawItemOnCanvas(ctx, state.draft, rec);
        }
        ctx.restore();
    }

    function DrawItemOnCanvas(ctx, item, rec) {
        const W = rec.cssWidth;
        const H = rec.cssHeight;
        const scale = rec.cssWidth / rec.baseViewport.width;
        const strokePx = Math.max(1, (item.strokePt || 3) * scale);

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        if (item.type === "highlight") {
            const x = Math.min(item.x1, item.x2) * W;
            const y = Math.min(item.y1, item.y2) * H;
            const w = Math.abs(item.x2 - item.x1) * W;
            const h = Math.abs(item.y2 - item.y1) * H;
            ctx.fillStyle = HexToRgba(item.color, 0.35);
            ctx.fillRect(x, y, w, h);
        } else if (item.type === "underline") {
            ctx.strokeStyle = HexToRgba(item.color, 0.95);
            ctx.lineWidth = strokePx;
            ctx.beginPath();
            ctx.moveTo(item.x1 * W, item.y1 * H);
            ctx.lineTo(item.x2 * W, item.y2 * H);
            ctx.stroke();
        } else if (item.type === "box") {
            const x = Math.min(item.x1, item.x2) * W;
            const y = Math.min(item.y1, item.y2) * H;
            const w = Math.abs(item.x2 - item.x1) * W;
            const h = Math.abs(item.y2 - item.y1) * H;
            ctx.strokeStyle = HexToRgba(item.color, 0.95);
            ctx.lineWidth = strokePx;
            ctx.strokeRect(x, y, w, h);
        } else if (item.type === "circle") {
            const cx = ((item.x1 + item.x2) / 2) * W;
            const cy = ((item.y1 + item.y2) / 2) * H;
            const rx = Math.abs(item.x2 - item.x1) * W / 2;
            const ry = Math.abs(item.y2 - item.y1) * H / 2;
            if (rx > 0.5 && ry > 0.5) {
                ctx.strokeStyle = HexToRgba(item.color, 0.95);
                ctx.lineWidth = strokePx;
                ctx.beginPath();
                ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
                ctx.stroke();
            }
        } else if (item.type === "arrow") {
            const x1 = item.x1 * W, y1 = item.y1 * H;
            const x2 = item.x2 * W, y2 = item.y2 * H;
            const dx = x2 - x1, dy = y2 - y1;
            const len = Math.hypot(dx, dy);
            if (len > 1) {
                const ang = Math.atan2(dy, dx);
                const headLen = Math.min(len * 0.48, Math.max(10 * scale, strokePx * 4.2));
                const spread = 0.46; // ~26 deg
                ctx.strokeStyle = HexToRgba(item.color, 0.95);
                ctx.lineWidth = strokePx;
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(x2 - headLen * Math.cos(ang - spread), y2 - headLen * Math.sin(ang - spread));
                ctx.lineTo(x2, y2);
                ctx.lineTo(x2 - headLen * Math.cos(ang + spread), y2 - headLen * Math.sin(ang + spread));
                ctx.stroke();
            }
        } else if (item.type === "pen" && item.points && item.points.length > 0) {
            ctx.strokeStyle = HexToRgba(item.color, 0.95);
            ctx.lineWidth = strokePx;
            ctx.beginPath();
            ctx.moveTo(item.points[0].x * W, item.points[0].y * H);
            if (item.points.length === 1) {
                ctx.lineTo(item.points[0].x * W + 0.1, item.points[0].y * H + 0.1);
            } else {
                for (let i = 1; i < item.points.length; i++) {
                    ctx.lineTo(item.points[i].x * W, item.points[i].y * H);
                }
            }
            ctx.stroke();
        } else if (item.type === "text" && item.text) {
            const fontPx = (item.fontPt || 16) * scale;
            const lineH = fontPx * 1.25;
            const lines = String(item.text).split("\n");
            ctx.font = "700 " + fontPx + "px Helvetica, Arial, sans-serif";
            ctx.fillStyle = item.color;
            ctx.textBaseline = "alphabetic";
            const x = item.x * W;
            const yTop = item.y * H;
            for (let i = 0; i < lines.length; i++) {
                ctx.fillText(lines[i], x, yTop + i * lineH + fontPx * 0.82);
            }
        }

        ctx.restore();
    }

    /* ---------------- Pointer Interaction ---------------- */

    function GetNormPoint(e, canvas) {
        const r = canvas.getBoundingClientRect();
        return {
            x: Clamp01((e.clientX - r.left) / Math.max(1, r.width)),
            y: Clamp01((e.clientY - r.top) / Math.max(1, r.height)),
        };
    }

    function FindTextItemAt(pageIndex, nx, ny) {
        if (!state) return -1;
        const rec = state.pages[pageIndex];
        if (!rec) return -1;
        const W = rec.cssWidth;
        const H = rec.cssHeight;
        const scale = W / rec.baseViewport.width;
        const ctx = rec.drawCanvas.getContext("2d");

        for (let i = state.items.length - 1; i >= 0; i--) {
            const it = state.items[i];
            if (it.pageIndex !== pageIndex || it.type !== "text") continue;
            const fontPx = (it.fontPt || 16) * scale;
            const lineH = fontPx * 1.25;
            const lines = String(it.text || "").split("\n");
            ctx.save();
            ctx.font = "700 " + fontPx + "px Helvetica, Arial, sans-serif";
            let maxW = 24;
            for (let j = 0; j < lines.length; j++) {
                maxW = Math.max(maxW, ctx.measureText(lines[j]).width);
            }
            ctx.restore();
            const px = nx * W;
            const py = ny * H;
            const x0 = it.x * W - 6;
            const y0 = it.y * H - 4;
            const x1 = it.x * W + maxW + 6;
            const y1 = it.y * H + lines.length * lineH + 4;
            if (px >= x0 && px <= x1 && py >= y0 && py <= y1) return i;
        }
        return -1;
    }

    function BindPagePointerEvents(pageIndex, canvas) {
        canvas.addEventListener("pointerdown", (e) => {
            if (!state || state.tool === "pan") return;
            if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;

            CommitActiveTextEditor();

            const pt = GetNormPoint(e, canvas);

            // Text tool: either drag existing text or open inline editor
            if (state.tool === "text") {
                e.preventDefault();
                const hitIdx = FindTextItemAt(pageIndex, pt.x, pt.y);
                if (hitIdx >= 0) {
                    const it = state.items[hitIdx];
                    PushHistory();
                    state.draggingText = {
                        index: hitIdx,
                        pageIndex: pageIndex,
                        pointerId: e.pointerId,
                        offsetX: pt.x - it.x,
                        offsetY: pt.y - it.y,
                    };
                    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
                } else {
                    OpenTextEditor(pageIndex, pt.x, pt.y);
                }
                return;
            }

            e.preventDefault();
            try { canvas.setPointerCapture(e.pointerId); } catch (err) {}

            const sz = SIZES[state.size] || SIZES.M;
            if (state.tool === "pen") {
                state.draft = {
                    type: "pen",
                    pageIndex: pageIndex,
                    color: state.color,
                    strokePt: sz.strokePt,
                    points: [{ x: pt.x, y: pt.y }],
                };
            } else {
                state.draft = {
                    type: state.tool,
                    pageIndex: pageIndex,
                    color: state.color,
                    strokePt: sz.strokePt,
                    x1: pt.x,
                    y1: pt.y,
                    x2: pt.x,
                    y2: pt.y,
                };
            }
            state.activePointerId = e.pointerId;
            RedrawPageOverlay(pageIndex);
        });

        canvas.addEventListener("pointermove", (e) => {
            if (!state) return;

            if (state.draggingText && state.draggingText.pageIndex === pageIndex && state.draggingText.pointerId === e.pointerId) {
                e.preventDefault();
                const pt = GetNormPoint(e, canvas);
                const it = state.items[state.draggingText.index];
                if (it) {
                    it.x = Clamp01(pt.x - state.draggingText.offsetX);
                    it.y = Clamp01(pt.y - state.draggingText.offsetY);
                    RedrawPageOverlay(pageIndex);
                }
                return;
            }

            if (!state.draft || state.draft.pageIndex !== pageIndex || state.activePointerId !== e.pointerId) return;
            e.preventDefault();
            const pt = GetNormPoint(e, canvas);

            if (state.draft.type === "pen") {
                const pts = state.draft.points;
                const last = pts[pts.length - 1];
                if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.0022) {
                    pts.push({ x: pt.x, y: pt.y });
                }
            } else {
                let x2 = pt.x;
                let y2 = pt.y;
                if (state.draft.type === "underline" && e.shiftKey) {
                    y2 = state.draft.y1;
                }
                state.draft.x2 = x2;
                state.draft.y2 = y2;
            }
            RedrawPageOverlay(pageIndex);
        });

        const finishPointer = (e) => {
            if (!state) return;

            if (state.draggingText && state.draggingText.pointerId === e.pointerId) {
                try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
                state.draggingText = null;
                SyncToolbarUI();
                return;
            }

            if (!state.draft || state.draft.pageIndex !== pageIndex || state.activePointerId !== e.pointerId) return;
            try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}

            const item = state.draft;
            state.draft = null;
            state.activePointerId = null;

            // Ignore accidental tiny taps (< ~2px)
            let keep = false;
            if (item.type === "pen") {
                keep = item.points && item.points.length >= 2;
            } else {
                const rec = state.pages[pageIndex];
                const distPx = Math.hypot((item.x2 - item.x1) * rec.cssWidth, (item.y2 - item.y1) * rec.cssHeight);
                keep = distPx >= 4;
            }

            if (keep) {
                PushHistory();
                state.items.push(item);
                SyncToolbarUI();
            }
            RedrawPageOverlay(pageIndex);
        };

        canvas.addEventListener("pointerup", finishPointer);
        canvas.addEventListener("pointercancel", finishPointer);
    }

    /* ---------------- Inline Floating Text Editor ---------------- */

    function OpenTextEditor(pageIndex, nx, ny) {
        if (!state) return;
        CommitActiveTextEditor();

        const rec = state.pages[pageIndex];
        if (!rec) return;
        const sz = SIZES[state.size] || SIZES.M;
        const scale = rec.cssWidth / rec.baseViewport.width;
        const fontPx = Math.max(10, Math.round(sz.fontPt * scale));

        const box = document.createElement("div");
        box.className = "mk-text-editor";
        const leftPx = Math.min(Math.max(4, Math.round(nx * rec.cssWidth)), Math.max(4, rec.cssWidth - 156));
        const topPx = Math.min(Math.max(4, Math.round(ny * rec.cssHeight)), Math.max(4, rec.cssHeight - 54));
        box.style.left = leftPx + "px";
        box.style.top = topPx + "px";

        const input = document.createElement("textarea");
        input.className = "mk-text-input";
        input.rows = 1;
        input.placeholder = "Type text…";
        input.style.fontSize = fontPx + "px";
        input.style.color = state.color;
        if (state.color.toUpperCase() === "#FFFFFF" || state.color.toUpperCase() === "#FACC15") {
            input.classList.add("is-light-ink");
        }

        const bar = document.createElement("div");
        bar.className = "mk-text-bar";
        bar.innerHTML =
            '<button type="button" class="mk-text-ok">Done</button>' +
            '<button type="button" class="mk-text-cancel">Cancel</button>';

        box.appendChild(input);
        box.appendChild(bar);
        rec.wrapEl.appendChild(box);

        state.textEditor = {
            pageIndex: pageIndex,
            nx: leftPx / Math.max(1, rec.cssWidth),
            ny: topPx / Math.max(1, rec.cssHeight),
            box: box,
            input: input,
        };

        input.addEventListener("input", () => {
            input.style.height = "auto";
            input.style.height = Math.max(28, input.scrollHeight + 4) + "px";
        });

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                CommitActiveTextEditor();
            } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                CancelActiveTextEditor();
            }
        });

        bar.querySelector(".mk-text-ok").addEventListener("click", (e) => {
            e.stopPropagation();
            CommitActiveTextEditor();
        });
        bar.querySelector(".mk-text-cancel").addEventListener("click", (e) => {
            e.stopPropagation();
            CancelActiveTextEditor();
        });

        setTimeout(() => { try { input.focus(); } catch (e) {} }, 0);
    }

    function CommitActiveTextEditor() {
        if (!state || !state.textEditor) return;
        const ed = state.textEditor;
        state.textEditor = null;
        const raw = (ed.input.value || "").replace(/\r\n/g, "\n").trim();
        ed.box.remove();
        if (!raw) return;

        const sz = SIZES[state.size] || SIZES.M;
        PushHistory();
        state.items.push({
            type: "text",
            pageIndex: ed.pageIndex,
            x: ed.nx,
            y: ed.ny,
            text: raw,
            color: state.color,
            fontPt: sz.fontPt,
        });
        RedrawPageOverlay(ed.pageIndex);
        SyncToolbarUI();
    }

    function CancelActiveTextEditor() {
        if (!state || !state.textEditor) return;
        state.textEditor.box.remove();
        state.textEditor = null;
    }

    /* ---------------- Keyboard Shortcuts ---------------- */

    function OnKeyDown(e) {
        if (!state) return;
        const isMod = e.ctrlKey || e.metaKey;
        const inText = e.target && (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT");

        if (e.key === "Escape") {
            if (state.textEditor) {
                e.preventDefault();
                CancelActiveTextEditor();
                return;
            }
            e.preventDefault();
            CloseStudio(false);
            return;
        }

        if (inText) return;

        if (isMod && e.key.toLowerCase() === "z") {
            e.preventDefault();
            if (e.shiftKey) Redo();
            else Undo();
        } else if (isMod && e.key.toLowerCase() === "y") {
            e.preventDefault();
            Redo();
        }
    }

    /* ---------------- Burn Markups into PDF with pdf-lib ---------------- */

    async function BurnMarkupsIntoPdf() {
        if (!window.PDFLib) throw new Error("PDFLib is not available.");
        const pdfDoc = await PDFLib.PDFDocument.load(state.pdfBytes);
        const pdfPages = pdfDoc.getPages();
        let fontBold = null;

        const ensureFont = async () => {
            if (!fontBold) {
                fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
            }
            return fontBold;
        };

        for (let i = 0; i < state.items.length; i++) {
            const item = state.items[i];
            const rec = state.pages[item.pageIndex];
            const page = pdfPages[item.pageIndex];
            if (!rec || !page) continue;

            const vp = rec.baseViewport;
            const toPdf = (nx, ny) => {
                const pt = vp.convertToPdfPoint(nx * vp.width, ny * vp.height);
                return { x: pt[0], y: pt[1] };
            };

            const rgbObj = HexToRgb01(item.color);
            const color = PDFLib.rgb(rgbObj.r, rgbObj.g, rgbObj.b);
            const thickness = item.strokePt || 3;

            if (item.type === "highlight") {
                const p1 = toPdf(item.x1, item.y1);
                const p2 = toPdf(item.x2, item.y2);
                const rx = Math.min(p1.x, p2.x);
                const ry = Math.min(p1.y, p2.y);
                const rw = Math.abs(p2.x - p1.x);
                const rh = Math.abs(p2.y - p1.y);
                if (rw > 0.2 && rh > 0.2) {
                    page.drawRectangle({
                        x: rx,
                        y: ry,
                        width: rw,
                        height: rh,
                        color: color,
                        opacity: 0.35,
                    });
                }
            } else if (item.type === "underline") {
                const p1 = toPdf(item.x1, item.y1);
                const p2 = toPdf(item.x2, item.y2);
                page.drawLine({
                    start: p1,
                    end: p2,
                    thickness: thickness,
                    color: color,
                    opacity: 0.95,
                    lineCap: PDFLib.LineCapStyle.Round,
                });
            } else if (item.type === "box") {
                const p1 = toPdf(item.x1, item.y1);
                const p2 = toPdf(item.x2, item.y2);
                const rx = Math.min(p1.x, p2.x);
                const ry = Math.min(p1.y, p2.y);
                const rw = Math.abs(p2.x - p1.x);
                const rh = Math.abs(p2.y - p1.y);
                if (rw > 0.2 && rh > 0.2) {
                    page.drawRectangle({
                        x: rx,
                        y: ry,
                        width: rw,
                        height: rh,
                        borderColor: color,
                        borderWidth: thickness,
                        borderOpacity: 0.95,
                    });
                }
            } else if (item.type === "circle") {
                const p1 = toPdf(item.x1, item.y1);
                const p2 = toPdf(item.x2, item.y2);
                const cx = (p1.x + p2.x) / 2;
                const cy = (p1.y + p2.y) / 2;
                const rx = Math.abs(p2.x - p1.x) / 2;
                const ry = Math.abs(p2.y - p1.y) / 2;
                if (rx > 0.2 && ry > 0.2) {
                    page.drawEllipse({
                        x: cx,
                        y: cy,
                        xScale: rx,
                        yScale: ry,
                        borderColor: color,
                        borderWidth: thickness,
                        borderOpacity: 0.95,
                    });
                }
            } else if (item.type === "arrow") {
                const p1 = toPdf(item.x1, item.y1);
                const p2 = toPdf(item.x2, item.y2);
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const len = Math.hypot(dx, dy);
                if (len > 0.5) {
                    const ang = Math.atan2(dy, dx);
                    const headLen = Math.min(len * 0.48, Math.max(10, thickness * 4.2));
                    const spread = 0.46;
                    page.drawLine({
                        start: p1,
                        end: p2,
                        thickness: thickness,
                        color: color,
                        opacity: 0.95,
                        lineCap: PDFLib.LineCapStyle.Round,
                    });
                    const w1 = {
                        x: p2.x - headLen * Math.cos(ang - spread),
                        y: p2.y - headLen * Math.sin(ang - spread),
                    };
                    const w2 = {
                        x: p2.x - headLen * Math.cos(ang + spread),
                        y: p2.y - headLen * Math.sin(ang + spread),
                    };
                    page.drawLine({
                        start: w1,
                        end: p2,
                        thickness: thickness,
                        color: color,
                        opacity: 0.95,
                        lineCap: PDFLib.LineCapStyle.Round,
                    });
                    page.drawLine({
                        start: w2,
                        end: p2,
                        thickness: thickness,
                        color: color,
                        opacity: 0.95,
                        lineCap: PDFLib.LineCapStyle.Round,
                    });
                }
            } else if (item.type === "pen" && item.points && item.points.length >= 2) {
                for (let k = 1; k < item.points.length; k++) {
                    const p1 = toPdf(item.points[k - 1].x, item.points[k - 1].y);
                    const p2 = toPdf(item.points[k].x, item.points[k].y);
                    page.drawLine({
                        start: p1,
                        end: p2,
                        thickness: thickness,
                        color: color,
                        opacity: 0.95,
                        lineCap: PDFLib.LineCapStyle.Round,
                    });
                }
            } else if (item.type === "text" && item.text) {
                const font = await ensureFont();
                const fontPt = item.fontPt || 16;
                const lineH = fontPt * 1.25;
                const lines = String(item.text).split("\n");
                const rawRot = page.getRotation ? (page.getRotation().angle || 0) : 0;
                const rot = ((rawRot % 360) + 360) % 360;

                for (let l = 0; l < lines.length; l++) {
                    const safeLine = SanitizeWinAnsi(lines[l]);
                    if (!safeLine) continue;
                    const vx = item.x * vp.width;
                    const vy = item.y * vp.height + l * lineH + fontPt * 0.82;
                    const pt = vp.convertToPdfPoint(vx, vy);
                    page.drawText(safeLine, {
                        x: pt[0],
                        y: pt[1],
                        size: fontPt,
                        font: font,
                        color: color,
                        rotate: rot ? PDFLib.degrees(rot) : undefined,
                    });
                }
            }
        }

        const dataUri = await pdfDoc.saveAsBase64({ dataUri: true });
        const markedPdf = new PDF();
        markedPdf.UUID = crypto.randomUUID();
        markedPdf.SessionId = state.sourcePdf.SessionId;
        const baseName = (typeof PdfName !== "undefined" && PdfName.Base)
            ? PdfName.Base(state.sourcePdf.Name)
            : String(state.sourcePdf.Name || "Document").replace(/\.pdf$/i, "");
        markedPdf.Name = baseName.endsWith("_Markup") ? (baseName + ".pdf") : (baseName + "_Markup.pdf");
        markedPdf.Base64Url = dataUri;
        markedPdf.BlobUrl = Base64ToObjectUrl(dataUri);
        markedPdf.PageCount = pdfDoc.getPageCount();
        markedPdf.Base64Size = dataUri.length;
        return markedPdf;
    }

    async function ApplyMarkups() {
        if (!state || state.applying) return;
        CommitActiveTextEditor();

        if (state.items.length === 0) {
            Toast("info", "No markups added", "Draw or add text first, or click Cancel.");
            return;
        }

        state.applying = true;
        const applyBtn = overlayEl.querySelector("#mkApply");
        if (applyBtn) {
            applyBtn.disabled = true;
            applyBtn.querySelector("span").textContent = "Applying…";
        }

        try {
            const markedPdf = await BurnMarkupsIntoPdf();
            const cb = state.onApplied;
            const count = state.items.length;
            CloseStudio(true);
            if (typeof cb === "function") {
                await cb(markedPdf, count);
            }
        } catch (err) {
            console.error("[Markup] Apply failed:", err);
            if (typeof PDFMaster !== "undefined" && PDFMaster.LogError) PDFMaster.LogError(err);
            if (IsPasswordError(err)) {
                Toast("error", "Encrypted PDF cannot be marked up", "This PDF is password-protected or locked against editing.");
            } else {
                Toast("error", "Could not apply markups", String(err && err.message ? err.message : err));
            }
        } finally {
            if (state) state.applying = false;
            if (applyBtn) {
                applyBtn.disabled = false;
                applyBtn.querySelector("span").textContent = "Apply";
            }
        }
    }

    /* ---------------- Open & Close Lifecycle ---------------- */

    function OnResize() {
        if (!state || state.zoomMode !== "fit") return;
        clearTimeout(state.resizeTimer);
        state.resizeTimer = setTimeout(() => {
            if (state && state.zoomMode === "fit") RenderAllPages();
        }, 160);
    }

    function CloseStudio(force) {
        if (!state) return;
        if (!force && state.items.length > 0) {
            const ok = window.confirm("Discard " + state.items.length + " unsaved markup" + (state.items.length === 1 ? "" : "s") + "?");
            if (!ok) return;
        }
        CancelActiveTextEditor();
        window.removeEventListener("keydown", OnKeyDown);
        window.removeEventListener("resize", OnResize);
        clearTimeout(state.resizeTimer);
        if (state.pdfDoc) {
            try { state.pdfDoc.destroy(); } catch (e) {}
        }
        state = null;
        if (overlayEl) {
            overlayEl.hidden = true;
            const pagesEl = overlayEl.querySelector("#mkPages");
            if (pagesEl) pagesEl.innerHTML = "";
        }
    }

    async function OpenStudio(pdf, onApplied) {
        if (!pdf) {
            Toast("info", "No document selected", "Open a PDF first.");
            return;
        }
        if (state) CloseStudio(true);

        const el = EnsureOverlayDom();
        el.hidden = false;
        el.querySelector("#mkDocName").textContent = pdf.Name || "Document.pdf";

        const pagesEl = el.querySelector("#mkPages");
        pagesEl.innerHTML =
            '<div class="mk-loading"><div class="mk-spinner"></div><div>Loading PDF for markup…</div></div>';

        state = {
            sourcePdf: pdf,
            onApplied: onApplied,
            pdfBytes: null,
            pdfDoc: null,
            pages: [],
            items: [],
            undoStack: [],
            redoStack: [],
            draft: null,
            draggingText: null,
            textEditor: null,
            activePointerId: null,
            tool: "highlight",
            highlightColor: "#FACC15",
            inkColor: "#E11D48",
            color: "#FACC15",
            size: "M",
            zoomMode: "fit",
            zoomPct: 100,
            renderToken: 0,
            applying: false,
            resizeTimer: null,
        };

        SetTool("highlight");
        SetSize("M");
        window.addEventListener("keydown", OnKeyDown);
        window.addEventListener("resize", OnResize);

        try {
            const [pdfjsLib, bytes] = await Promise.all([
                LoadPdfJsFallback(),
                GetPdfBytes(pdf),
            ]);
            if (!state) return;

            // Quick pdf-lib editability check? No, load lazily on Apply, but verify PDF.js opens it cleanly.
            state.pdfBytes = bytes;
            // Pass a copy to PDF.js so its worker transfer doesn't detach state.pdfBytes!
            const loadingTask = pdfjsLib.getDocument({ data: bytes.slice(0) });
            const pdfDoc = await loadingTask.promise;
            if (!state) {
                try { pdfDoc.destroy(); } catch (e) {}
                return;
            }
            state.pdfDoc = pdfDoc;
            pagesEl.innerHTML = "";

            for (let p = 1; p <= pdfDoc.numPages; p++) {
                const pdfPage = await pdfDoc.getPage(p);
                if (!state) return;
                const baseViewport = pdfPage.getViewport({ scale: 1 });

                const wrapEl = document.createElement("div");
                wrapEl.className = "mk-page-wrap";
                wrapEl.dataset.page = String(p);

                const pdfCanvas = document.createElement("canvas");
                pdfCanvas.className = "mk-pdf-canvas";

                const drawCanvas = document.createElement("canvas");
                drawCanvas.className = "mk-draw-canvas";

                const badge = document.createElement("div");
                badge.className = "mk-page-num";
                badge.textContent = p + " / " + pdfDoc.numPages;

                wrapEl.appendChild(pdfCanvas);
                wrapEl.appendChild(drawCanvas);
                wrapEl.appendChild(badge);
                pagesEl.appendChild(wrapEl);

                const idx = p - 1;
                state.pages.push({
                    pageNumber: p,
                    pdfPage: pdfPage,
                    baseViewport: baseViewport,
                    wrapEl: wrapEl,
                    pdfCanvas: pdfCanvas,
                    drawCanvas: drawCanvas,
                    cssWidth: baseViewport.width,
                    cssHeight: baseViewport.height,
                    scale: 1,
                    renderTask: null,
                });

                BindPagePointerEvents(idx, drawCanvas);
            }

            await RenderAllPages();
            SyncToolbarUI();
        } catch (err) {
            console.error("[Markup] Open failed:", err);
            if (typeof PDFMaster !== "undefined" && PDFMaster.LogError) PDFMaster.LogError(err);
            CloseStudio(true);
            if (IsPasswordError(err)) {
                Toast("error", "Password-protected PDF", "Markup cannot open encrypted PDFs yet.");
            } else {
                Toast("error", "Could not open Markup Studio", String(err && err.message ? err.message : err));
            }
        }
    }

    window.PdfMarkupStudio = {
        Open: OpenStudio,
        Close: CloseStudio,
        IsOpen() { return !!state; },
    };
})();
