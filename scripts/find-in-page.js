/*
 * PDF Master — Find in Page (Ctrl+F / Cmd+F) text search for the open PDF.  [Harold]
 *
 * 100% client-side. Uses the self-hosted PDF.js (/vendor/pdfjs/) text extraction
 * (page.getTextContent()) and draws a lightweight highlight overlay on each page of the
 * PDF.js canvas viewer (scripts/mobile-pdf-viewer.js).
 *
 * Desktop browsers normally show the built-in <object> PDF viewer, which gives the page no
 * access to its pixels or text positions. While the Find bar is open on desktop, the open
 * document is shown in the same PDF.js canvas viewer mobile uses; closing Find restores the
 * built-in viewer. Mobile/tablet already use the canvas viewer.
 *
 * Security: all DOM is built with createElement / textContent. Search queries and PDF text are
 * never written with innerHTML.
 */
(function () {
    "use strict";

    const NO_TEXT_MSG = "This PDF appears to be scanned or image-only — no searchable text was found.";
    const INPUT_DEBOUNCE_MS = 160;

    const state = {
        open: false,
        query: "",
        matchCase: false,
        matches: [],        // { page, start, end, rects: [{x,y,w,h}] }  rects in PDF points (scale 1 viewport, top-left origin)
        active: -1,
        index: null,        // { key, doc, pages: [{ num, width, height, text, chars, hasText }], hasText }
        indexPromise: null,
        indexKey: "",
        token: 0,
        forcedCanvas: false,
        switching: false,
        statusKind: "",
        debounceTimer: 0,
        layoutTimer: 0,
        lastFocus: null,
    };

    /* ---------------- Small helpers ---------------- */

    const $ = (id) => document.getElementById(id);

    function ActivePdf() {
        try { return (typeof PageUI !== "undefined" && PageUI.PdfViewerSource) ? PageUI.PdfViewerSource : null; }
        catch (e) { return null; }
    }

    function DocKey() {
        const pdf = ActivePdf();
        if (!pdf) return "";
        const uuid = ($("ActiveUUID") || {}).value || "";
        return uuid + "|" + (pdf.UUID || "") + "|" + (pdf.BlobUrl || "");
    }

    function HasOpenPdf() {
        const viewer = $("pdfViewer");
        return !!ActivePdf() && !!viewer && !viewer.hidden;
    }

    function CanvasActive() {
        return !!(window.MobilePdfViewer && MobilePdfViewer.IsActive() && MobilePdfViewer.GetDocument());
    }

    function DecodeBase64Url(dataUrl) {
        const b64 = dataUrl.includes(",") ? dataUrl.substring(dataUrl.indexOf(",") + 1) : dataUrl;
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    function Mul(m1, m2) {
        return [
            m1[0] * m2[0] + m1[2] * m2[1],
            m1[1] * m2[0] + m1[3] * m2[1],
            m1[0] * m2[2] + m1[2] * m2[3],
            m1[1] * m2[2] + m1[3] * m2[3],
            m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
            m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
        ];
    }

    function YieldToUi() {
        return new Promise((r) => setTimeout(r, 0));
    }

    /* ---------------- Find bar UI ---------------- */

    let bar, input, status, btnCase, btnPrev, btnNext, btnClose, findBtn;

    function SvgIcon(paths) {
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("class", "i");
        svg.setAttribute("aria-hidden", "true");
        paths.forEach((d) => {
            const p = document.createElementNS(ns, "path");
            p.setAttribute("d", d);
            svg.appendChild(p);
        });
        return svg;
    }

    function MakeButton(cls, label, title, children) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = cls;
        b.setAttribute("aria-label", label);
        b.title = title || label;
        children.forEach((c) => b.appendChild(c));
        return b;
    }

    function BuildUi() {
        const stage = $("pdfWrap");
        if (!stage || $("pdfFindBar")) return;

        bar = document.createElement("div");
        bar.id = "pdfFindBar";
        bar.className = "pdf-find";
        bar.hidden = true;
        bar.setAttribute("role", "search");
        bar.setAttribute("aria-label", "Find in PDF");

        const row = document.createElement("div");
        row.className = "pdf-find-row";

        const icon = SvgIcon(["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "m20 20-3.5-3.5"]);
        icon.classList.add("pdf-find-icon");
        row.appendChild(icon);

        input = document.createElement("input");
        input.type = "search";
        input.id = "pdfFindInput";
        input.className = "pdf-find-input";
        input.placeholder = "Find in PDF…";
        input.maxLength = 200;
        input.setAttribute("aria-label", "Find in PDF");
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("enterkeyhint", "search");
        row.appendChild(input);

        const aa = document.createElement("span");
        aa.className = "pdf-find-aa";
        aa.textContent = "Aa";
        aa.setAttribute("aria-hidden", "true");
        btnCase = MakeButton("pdf-find-btn pdf-find-case", "Match case", "Match case", [aa]);
        btnCase.id = "pdfFindCase";
        btnCase.setAttribute("aria-pressed", "false");
        row.appendChild(btnCase);

        status = document.createElement("span");
        status.id = "pdfFindStatus";
        status.className = "pdf-find-status";
        status.setAttribute("role", "status");
        status.setAttribute("aria-live", "polite");
        row.appendChild(status);

        btnPrev = MakeButton("pdf-find-btn", "Previous match (Shift+Enter)", "Previous match (Shift+Enter)", [SvgIcon(["m6 15 6-6 6 6"])]);
        btnPrev.id = "pdfFindPrev";
        row.appendChild(btnPrev);

        btnNext = MakeButton("pdf-find-btn", "Next match (Enter)", "Next match (Enter)", [SvgIcon(["m6 9 6 6 6-6"])]);
        btnNext.id = "pdfFindNext";
        row.appendChild(btnNext);

        btnClose = MakeButton("pdf-find-btn pdf-find-close", "Close Find (Esc)", "Close Find (Esc)", [SvgIcon(["M6 6l12 12M18 6 6 18"])]);
        btnClose.id = "pdfFindClose";
        row.appendChild(btnClose);

        const note = document.createElement("div");
        note.id = "pdfFindNote";
        note.className = "pdf-find-note";
        note.hidden = true;

        bar.appendChild(row);
        bar.appendChild(note);
        stage.appendChild(bar);

        // Find in Page toolbar button (after Share).
        const share = $("btnShare");
        if (share && share.parentNode) {
            findBtn = document.createElement("button");
            findBtn.type = "button";
            findBtn.className = "tb doc-action";
            findBtn.id = "btnFind";
            findBtn.setAttribute("aria-label", "Find in Page");
            const label = document.createElement("span");
            label.textContent = "Find";
            const use = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            use.setAttribute("class", "i");
            const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
            u.setAttribute("href", "#i-find");
            use.appendChild(u);
            findBtn.appendChild(use);
            findBtn.appendChild(label);
            share.parentNode.insertBefore(findBtn, share.nextSibling);
            findBtn.addEventListener("click", () => {
                if (!HasOpenPdf()) {
                    if (window.Toast) Toast.show("info", "Find in Page isn't available", "Open a PDF to search its text", { duration: 3000 });
                    return;
                }
                if (state.open) { input.focus(); input.select(); return; }
                OpenFind();
            });
        }

        input.addEventListener("input", () => {
            clearTimeout(state.debounceTimer);
            state.debounceTimer = setTimeout(() => RunSearch(input.value, { jump: true }), INPUT_DEBOUNCE_MS);
        });
        bar.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                clearTimeout(state.debounceTimer);
                if (input.value !== state.query) {
                    RunSearch(input.value, { jump: true }).then(() => { if (e.shiftKey) Step(-1); });
                } else {
                    Step(e.shiftKey ? -1 : 1);
                }
            } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                CloseFind();
            }
        });
        btnPrev.addEventListener("click", () => { if (state.matches.length) Step(-1); input.focus(); });
        btnNext.addEventListener("click", () => { if (state.matches.length) Step(1); input.focus(); });
        btnClose.addEventListener("click", () => CloseFind());
        btnCase.addEventListener("click", () => {
            state.matchCase = !state.matchCase;
            btnCase.setAttribute("aria-pressed", state.matchCase ? "true" : "false");
            btnCase.classList.toggle("is-on", state.matchCase);
            RunSearch(input.value, { jump: true });
            input.focus();
        });

        // Ctrl+F / Cmd+F (capture so it wins over other handlers). Only when a PDF is open.
        document.addEventListener("keydown", (e) => {
            const k = e.key;
            if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === "f" || k === "F")) {
                if (!HasOpenPdf()) return; // let the browser's own find work
                if (IsOtherModalOpen()) return;
                // Typing in another text field (e.g. sidebar inline rename): leave Ctrl+F alone.
                if (!state.open && IsEditableOutsideFind(document.activeElement)) return;
                if (state.open && IsEditableOutsideFind(document.activeElement)) return;
                e.preventDefault();
                e.stopPropagation();
                if (!state.open) OpenFind();
                else { input.focus(); input.select(); }
            }
        }, true);

        // Keep the Find button availability in sync with the viewer.
        const viewer = $("pdfViewer");
        if (viewer && typeof MutationObserver === "function") {
            new MutationObserver(() => OnViewerChanged()).observe(viewer, { childList: true, attributes: true, attributeFilter: ["hidden", "class"] });
            const stageObs = new MutationObserver(() => OnViewerChanged());
            stageObs.observe(viewer.parentNode, { attributes: true, attributeFilter: ["hidden"] });
        }
        // Escape closes Find even when focus has moved outside the Find bar.
        document.addEventListener("keydown", (e) => {
            if (e.key !== "Escape" || !state.open) return;
            if (IsOtherModalOpen()) return;
            if (bar.contains(e.target)) return; // handled by the Find bar's own handler
            e.preventDefault();
            CloseFind();
        });
        window.addEventListener("resize", ScheduleLayout);
        if (viewer && typeof ResizeObserver === "function") {
            new ResizeObserver(() => ScheduleLayout()).observe(viewer);
        }
        // Page canvases are re-created/resized by the canvas viewer on zoom; re-attach overlays after.
        if (viewer && typeof MutationObserver === "function") {
            new MutationObserver((muts) => {
                if (!state.open || !state.matches.length) return;
                if (muts.some((m) => !(m.target.classList && m.target.classList.contains("pdf-find-layer")) &&
                    !(m.target.parentNode && m.target.parentNode.classList && m.target.parentNode.classList.contains("pdf-find-layer")))) {
                    ScheduleLayout();
                }
            }).observe(viewer, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
        }
        SyncButton();
    }

    function IsOtherModalOpen() {
        try { if (typeof PageUI !== "undefined" && PageUI._activeModal) return true; } catch (e) {}
        const studio = $("markupStudioOverlay");
        if (studio && !studio.hidden) return true;
        const mk = document.querySelector(".markup-studio, #markupStudio");
        return !!(mk && !mk.hidden);
    }

    const IS_MAC = (() => {
        try {
            const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
            return /mac|iphone|ipad|ipod/i.test(p);
        } catch (e) { return false; }
    })();
    const FIND_SHORTCUT = IS_MAC ? "Cmd+F" : "Ctrl+F";

    function IsEditableOutsideFind(el) {
        if (!el || el === input || (bar && bar.contains(el))) return false;
        const tag = el.tagName;
        if (tag === "TEXTAREA") return true;
        if (tag === "INPUT") {
            const type = (el.getAttribute("type") || "text").toLowerCase();
            return !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image"].includes(type);
        }
        return !!el.isContentEditable;
    }

    function SyncButton() {
        if (!findBtn) return;
        const ok = HasOpenPdf();
        findBtn.setAttribute("aria-disabled", ok ? "false" : "true");
        findBtn.classList.toggle("is-disabled", !ok);
        findBtn.title = ok ? "Find in Page (" + FIND_SHORTCUT + ")" : "Open a PDF to search its text";
        findBtn.setAttribute("aria-pressed", state.open ? "true" : "false");
        findBtn.classList.toggle("is-active", state.open);
    }

    let lastKey = null;
    function OnViewerChanged() {
        SyncButton();
        const key = DocKey();
        if (key === lastKey) {
            // Same document re-rendered (e.g. canvas viewer finished loading) — redraw highlights.
            if (state.open) ScheduleLayout();
            return;
        }
        lastKey = key;
        // Document switched, reloaded (rotate/markup/compress) or closed: drop cached text.
        InvalidateIndex();
        if (!state.open) return;
        if (!HasOpenPdf()) { CloseFind(true); return; }
        state.forcedCanvas = false;
        EnsureCanvasViewer().then(() => {
            if (!state.open) return;
            if (state.query) RunSearch(state.query, { jump: true });
            else SetStatus("", "");
        });
    }

    function PositionBar() {
        if (!bar || bar.hidden) return;
        const stage = $("pdfWrap");
        if (!stage) return;
        const r = stage.getBoundingClientRect();
        let top = r.top + 8;
        // Desktop and mobile: sit just below the canvas viewer's zoom bar so it never covers it.
        const mpvBar = stage.querySelector(".mpv-bar");
        if (mpvBar && mpvBar.offsetParent !== null) {
            top = Math.max(top, mpvBar.getBoundingClientRect().bottom + 6);
        }
        bar.style.top = Math.round(top) + "px";
        bar.style.right = Math.round(window.innerWidth - r.right + 14) + "px";
    }

    function SetStatus(text, kind, note) {
        if (!status) return;
        status.textContent = text || "";
        status.dataset.kind = kind || "";
        const n = $("pdfFindNote");
        if (n) {
            n.textContent = note || "";
            n.hidden = !note;
        }
        bar.classList.toggle("has-note", !!note);
        const none = state.matches.length === 0;
        [btnPrev, btnNext].forEach((b) => {
            b.setAttribute("aria-disabled", none ? "true" : "false");
            b.classList.toggle("is-disabled", none);
        });
    }

    /* ---------------- Desktop: swap in the PDF.js canvas viewer while Find is open ---------------- */

    async function EnsureCanvasViewer() {
        if (CanvasActive()) return true;
        if (!window.MobilePdfViewer || !HasOpenPdf()) return false;
        const pdf = ActivePdf();
        const viewer = $("pdfViewer");
        if (!MobilePdfViewer.ShouldUse()) state.forcedCanvas = true;
        state.switching = true;
        try {
            viewer.innerHTML = "";
            await MobilePdfViewer.Open(viewer, pdf, ($("ActiveFileName") || {}).value || "PDF");
            if (!state.open) {
                // Find was closed while the canvas viewer was still loading: put the
                // built-in viewer back and bail out.
                state.switching = false;
                // CloseFind may already have cleared forcedCanvas while the native viewer
                // was momentarily gone; if the canvas viewer is showing on a desktop
                // browser, force the restore.
                if (!state.forcedCanvas && !MobilePdfViewer.ShouldUse() && MobilePdfViewer.IsActive()) {
                    state.forcedCanvas = true;
                }
                RestoreNativeViewer();
                return false;
            }
            try {
                if (typeof PageUI !== "undefined" && PageUI._zoomMode === "percent" && PageUI._zoomPct && PageUI._zoomPct !== 100) {
                    MobilePdfViewer.SetZoomPercent(PageUI._zoomPct);
                }
            } catch (e) {}
        } finally {
            state.switching = false;
        }
        return CanvasActive();
    }

    function RestoreNativeViewer() {
        if (!state.forcedCanvas) return;
        state.forcedCanvas = false;
        const pdf = ActivePdf();
        const viewer = $("pdfViewer");
        if (!pdf || !viewer || !pdf.BlobUrl) return;
        state.switching = true;
        try {
            if (window.MobilePdfViewer) MobilePdfViewer.Close();
            viewer.innerHTML = "";
            let hash = "#toolbar=0&zoom=100";
            try { if (typeof PageUI !== "undefined") hash = PageUI.ViewerHash(); } catch (e) {}
            const name = ($("ActiveFileName") || {}).value || "PDF";
            if (navigator.pdfViewerEnabled) {
                const obj = document.createElement("object");
                obj.setAttribute("type", "application/pdf");
                obj.setAttribute("data", pdf.BlobUrl + hash);
                obj.setAttribute("aria-label", name);
                viewer.appendChild(obj);
            } else {
                const f = document.createElement("iframe");
                f.id = "pdfVieweriFrame";
                f.src = pdf.BlobUrl + hash;
                f.title = name;
                viewer.appendChild(f);
            }
        } finally {
            setTimeout(() => { state.switching = false; }, 0);
        }
    }

    /* ---------------- Open / close ---------------- */

    async function OpenFind() {
        if (!HasOpenPdf()) return;
        BuildUi();
        state.open = true;
        state.lastFocus = document.activeElement;
        lastKey = DocKey();
        bar.hidden = false;
        document.body.classList.add("find-open");
        SyncButton();
        PositionBar();
        input.focus();
        input.select();
        if (!CanvasActive()) SetStatus("Loading…", "busy");
        const ok = await EnsureCanvasViewer();
        if (!state.open) return;
        PositionBar();
        if (!ok) {
            SetStatus("Search unavailable", "none", "This PDF can't be searched right now (it may be password-protected).");
            return;
        }
        if (input.value) await RunSearch(input.value, { jump: true });
        else {
            const idx = await EnsureIndex();
            if (!state.open || input.value) return;
            if (idx && !idx.hasText) SetStatus("No text", "none", NO_TEXT_MSG);
            else SetStatus("", "");
        }
    }

    function CloseFind(silent) {
        if (!state.open) return;
        state.open = false;
        state.token++;
        clearTimeout(state.debounceTimer);
        ClearHighlights();
        state.matches = [];
        state.active = -1;
        bar.hidden = true;
        document.body.classList.remove("find-open");
        RestoreNativeViewer();
        SyncButton();
        if (!silent) {
            const target = (findBtn && findBtn.offsetParent !== null) ? findBtn : $("pdfViewer");
            try { if (target) target.focus({ preventScroll: true }); } catch (e) {}
        }
    }

    /* ---------------- Text extraction & indexing ---------------- */

    function InvalidateIndex() {
        state.token++;
        state.indexKey = "";
        if (state.index && state.index.ownDoc) {
            try { state.index.ownDoc.destroy(); } catch (e) {}
        }
        state.index = null;
        state.indexPromise = null;
        state.indexKey = "";
        state.matches = [];
        state.active = -1;
        ClearHighlights();
    }

    async function GetSearchDoc() {
        // Prefer the canvas viewer's already-parsed document.
        const live = window.MobilePdfViewer && MobilePdfViewer.GetDocument ? MobilePdfViewer.GetDocument() : null;
        if (live) return { doc: live, own: false };
        const pdf = ActivePdf();
        const lib = await MobilePdfViewer.LoadPdfJs();
        let bytes;
        if (pdf.Base64Url) bytes = DecodeBase64Url(pdf.Base64Url);
        else bytes = new Uint8Array(await (await fetch(pdf.BlobUrl)).arrayBuffer());
        const doc = await lib.getDocument({ data: bytes, isEvalSupported: false }).promise;
        return { doc, own: true };
    }

    function EnsureIndex() {
        const key = DocKey();
        if (state.index && state.indexKey === key) return Promise.resolve(state.index);
        if (state.indexPromise && state.indexKey === key) return state.indexPromise;
        state.indexKey = key;
        state.indexPromise = BuildIndex(key).then((idx) => {
            if (idx && state.indexKey === key) state.index = idx;
            return idx;
        }).catch((err) => {
            if (window.PDFMaster && PDFMaster.LogError) PDFMaster.LogError(err);
            state.indexPromise = null;
            return null;
        });
        return state.indexPromise;
    }

    async function BuildIndex(key) {
        const lib = window.pdfjsLib || await MobilePdfViewer.LoadPdfJs();
        const { doc, own } = await GetSearchDoc();
        const pages = [];
        let hasText = false;
        const total = doc.numPages;
        for (let n = 1; n <= total; n++) {
            if (key !== DocKey() || state.indexKey !== key) {
                if (own) { try { await doc.destroy(); } catch (e) {} }
                return null;
            }
            if (total > 12 && state.open) SetStatus("Indexing… " + n + "/" + total, "busy");
            const page = await doc.getPage(n);
            const viewport = page.getViewport({ scale: 1 });
            const content = await page.getTextContent({ includeMarkedContent: false });
            const built = BuildPageText(content.items, viewport, lib);
            built.num = n;
            built.width = viewport.width;
            built.height = viewport.height;
            if (built.hasText) hasText = true;
            pages.push(built);
            try { page.cleanup(); } catch (e) {}
            if (n % 5 === 0) await YieldToUi();
        }
        return { key, doc, ownDoc: own ? doc : null, pages, hasText };
    }

    /*
     * Builds one searchable string per page plus, for every character, the text item and
     * character offset it came from (null for synthetic spaces). Adjacent items on the same
     * line are joined directly when PDF.js split a word across runs, and with a space when
     * there is a visible gap (or an explicit space) between them.
     */
    function BuildPageText(items, viewport, lib) {
        let text = "";
        const chars = [];
        let hasText = false;
        let prev = null; // { endX, endY, h, str, vertical }

        const push = (s, itemIdx, offsetBase) => {
            for (let k = 0; k < s.length; k++) {
                text += s[k];
                chars.push(itemIdx < 0 ? null : { i: itemIdx, o: offsetBase + k });
            }
        };

        const geoms = [];
        items.forEach((item, idx) => {
            if (!item || typeof item.str !== "string") return;
            const tx = lib.Util.transform(viewport.transform, item.transform);
            const fontH = Math.hypot(tx[2], tx[3]) || Math.hypot(item.transform[2], item.transform[3]) || 1;
            const angle = Math.atan2(tx[1], tx[0]);
            const vertical = Math.abs(Math.cos(angle)) < 0.5;
            const g = {
                idx, str: item.str, tx, angle, fontH, vertical,
                w: Math.abs(item.width || 0),
                x: tx[4], y: tx[5],
            };
            // Advance direction unit vector (along the baseline).
            const len = Math.hypot(tx[0], tx[1]) || 1;
            g.ux = tx[0] / len; g.uy = tx[1] / len;
            geoms.push(g);
        });

        geoms.forEach((g, gi) => {
            if (g.str.trim()) hasText = true;
            if (prev) {
                const lineTol = Math.max(prev.h, g.fontH) * 0.5;
                // Distance perpendicular to the previous baseline.
                const dx = g.x - prev.endX, dy = g.y - prev.endY;
                const perp = Math.abs(-prev.uy * dx + prev.ux * dy);
                const along = dx * prev.ux + dy * prev.uy;
                const sameLine = !prev.eol && perp <= lineTol && along > -Math.max(prev.h, g.fontH) * 2;
                const boundarySpace = /\s$/.test(prev.str) || /^\s/.test(g.str);
                if (!sameLine) {
                    if (!boundarySpace && text && !/\s$/.test(text)) push(" ", -1, 0);
                } else if (!boundarySpace && along > Math.max(prev.h, g.fontH) * 0.18) {
                    push(" ", -1, 0);
                }
            }
            if (g.str.length) push(g.str, gi, 0);
            const adv = g.w;
            prev = {
                endX: g.x + g.ux * adv,
                endY: g.y + g.uy * adv,
                h: g.fontH,
                str: g.str,
                eol: !!items[g.idx].hasEOL,
            };
            if (!g.str.length && items[g.idx].hasEOL && prev) prev.eol = true;
        });

        return { text, chars, geoms, hasText };
    }

    /* ---------------- Searching ---------------- */

    function FoldCase(s) {
        const lower = s.toLowerCase();
        return lower.length === s.length ? lower : s;
    }

    function ComputeMatches(index, query, matchCase) {
        const matches = [];
        if (!query) return matches;
        const needle = matchCase ? query : FoldCase(query);
        for (const p of index.pages) {
            const hay = matchCase ? p.text : FoldCase(p.text);
            let from = 0;
            while (from <= hay.length - needle.length) {
                const at = hay.indexOf(needle, from);
                if (at < 0) break;
                matches.push({ page: p.num, start: at, end: at + needle.length, rects: MatchRects(p, at, at + needle.length) });
                from = at + Math.max(1, needle.length);
            }
        }
        return matches;
    }

    /* Rectangles (scale-1 viewport px, top-left origin) covering chars [start, end) of a page. */
    function MatchRects(p, start, end) {
        const rects = [];
        let cur = null; // { i, o0, o1 }
        const flush = () => {
            if (!cur) return;
            const g = p.geoms[cur.i];
            if (g) {
                const len = Math.max(1, g.str.length);
                const f0 = Math.min(1, cur.o0 / len);
                const f1 = Math.min(1, cur.o1 / len);
                const a0 = g.w * f0, a1 = g.w * f1;
                // Item box corners: along baseline from a0..a1, perpendicular -0.22h .. +0.92h.
                const nx = -g.uy, ny = g.ux; // "up" normal in screen coords (uy points down-ish for horizontal text)
                const h = g.fontH;
                const corners = [
                    [a0, -0.22 * h], [a1, -0.22 * h], [a1, 0.92 * h], [a0, 0.92 * h],
                ].map(([a, b]) => [g.x + g.ux * a - nx * b, g.y + g.uy * a - ny * b]);
                const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
                const x = Math.min(...xs), y = Math.min(...ys);
                rects.push({ x, y, w: Math.max(1.5, Math.max(...xs) - x), h: Math.max(1.5, Math.max(...ys) - y) });
            }
            cur = null;
        };
        for (let k = start; k < end; k++) {
            const c = p.chars[k];
            if (!c) { flush(); continue; }
            if (cur && cur.i === c.i && c.o === cur.o1) { cur.o1 = c.o + 1; continue; }
            flush();
            cur = { i: c.i, o0: c.o, o1: c.o + 1 };
        }
        flush();
        return rects;
    }

    async function RunSearch(query, opts) {
        opts = opts || {};
        if (!state.open) return;
        const myToken = ++state.token;
        state.query = query;
        if (!query || !query.trim()) {
            state.matches = [];
            state.active = -1;
            ClearHighlights();
            const idx = state.index;
            if (idx && !idx.hasText) SetStatus("No text", "none", NO_TEXT_MSG);
            else SetStatus("", "");
            return;
        }
        if (!state.index || state.indexKey !== DocKey()) SetStatus("Searching…", "busy");
        const idx = await EnsureIndex();
        if (myToken !== state.token || !state.open) return;
        if (!idx) { SetStatus("Search unavailable", "none"); return; }
        if (!idx.hasText) {
            state.matches = [];
            state.active = -1;
            ClearHighlights();
            SetStatus("No text", "none", NO_TEXT_MSG);
            return;
        }
        state.matches = ComputeMatches(idx, query, state.matchCase);
        if (!state.matches.length) {
            state.active = -1;
            ClearHighlights();
            SetStatus("No matches", "none", "No matches found for “" + query + "”.");
            return;
        }
        // Start at the first match on or after the page currently in view.
        const cur = CurrentPage();
        let first = state.matches.findIndex((m) => m.page >= cur);
        if (first < 0) first = 0;
        state.active = opts.jump === false && state.active >= 0 ? Math.min(state.active, state.matches.length - 1) : first;
        UpdateStatusCount();
        RenderHighlights();
        if (opts.jump !== false) ScrollToActive();
    }

    function UpdateStatusCount() {
        const n = state.matches.length;
        if (!n) return;
        SetStatus((state.active + 1) + " / " + n, "count");
        status.title = n + (n === 1 ? " match" : " matches") + (state.matchCase ? " (match case)" : "");
    }

    function Step(dir) {
        const n = state.matches.length;
        if (!n) return;
        state.active = (state.active + dir + n) % n;
        UpdateStatusCount();
        RenderHighlights();
        ScrollToActive();
    }

    function CurrentPage() {
        if (!window.MobilePdfViewer || !MobilePdfViewer.GetPageCount) return 1;
        const stage = $("pdfWrap");
        const sr = stage.getBoundingClientRect();
        const count = MobilePdfViewer.GetPageCount();
        for (let n = 1; n <= count; n++) {
            const el = MobilePdfViewer.GetPageElement(n);
            if (!el) continue;
            const r = el.getBoundingClientRect();
            if (r.bottom > sr.top + 40) return n;
        }
        return 1;
    }

    /* ---------------- Highlight overlay ---------------- */

    function ClearHighlights() {
        document.querySelectorAll(".pdf-find-layer").forEach((l) => l.remove());
    }

    function RenderHighlights() {
        ClearHighlights();
        if (!state.open || !state.matches.length || !state.index) return;
        const byPage = new Map();
        state.matches.forEach((m, i) => {
            if (!byPage.has(m.page)) byPage.set(m.page, []);
            byPage.get(m.page).push(i);
        });
        byPage.forEach((list, pageNum) => {
            const wrap = MobilePdfViewer.GetPageElement(pageNum);
            const p = state.index.pages[pageNum - 1];
            if (!wrap || !p) return;
            const layer = document.createElement("div");
            layer.className = "pdf-find-layer";
            layer.setAttribute("aria-hidden", "true");
            list.forEach((mi) => {
                const m = state.matches[mi];
                m.rects.forEach((r, ri) => {
                    const box = document.createElement("div");
                    box.className = "pdf-find-hit" + (mi === state.active ? " is-active" : "");
                    box.dataset.match = String(mi);
                    if (mi === state.active && ri === 0) box.dataset.activeFirst = "1";
                    box.style.left = (r.x / p.width * 100) + "%";
                    box.style.top = (r.y / p.height * 100) + "%";
                    box.style.width = (r.w / p.width * 100) + "%";
                    box.style.height = (r.h / p.height * 100) + "%";
                    layer.appendChild(box);
                });
            });
            wrap.appendChild(layer);
        });
    }

    function ScheduleLayout() {
        PositionBar();
        if (!state.open || !state.matches.length) return;
        clearTimeout(state.layoutTimer);
        state.layoutTimer = setTimeout(() => {
            // Overlays are positioned in % of the page box, so they follow zoom/resize
            // automatically; re-attach if the canvas viewer rebuilt any page element.
            const missing = state.matches.some((m) => {
                const wrap = MobilePdfViewer.GetPageElement(m.page);
                return wrap && !wrap.querySelector(".pdf-find-layer");
            });
            if (missing || !document.querySelector(".pdf-find-layer")) RenderHighlights();
        }, 60);
    }

    function ScrollToActive() {
        const m = state.matches[state.active];
        if (!m) return;
        const wrap = MobilePdfViewer.GetPageElement(m.page);
        if (!wrap) return;
        let el = wrap.querySelector('.pdf-find-hit[data-active-first="1"]');
        if (!el) { RenderHighlights(); el = wrap.querySelector('.pdf-find-hit[data-active-first="1"]'); }
        const stage = $("pdfWrap");
        const target = el || wrap;
        const tr = target.getBoundingClientRect();
        const sr = stage.getBoundingClientRect();
        const margin = 60;
        let topLimit = sr.top + margin;
        // Don't count the area covered by the floating Find bar as visible.
        if (bar && !bar.hidden) topLimit = Math.max(topLimit, bar.getBoundingClientRect().bottom + 12);
        const visible = tr.top >= topLimit && tr.bottom <= sr.bottom - margin && tr.left >= sr.left && tr.right <= sr.right;
        if (!visible) {
            const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            target.scrollIntoView({ block: "center", inline: "center", behavior: reduce ? "auto" : "smooth" });
        }
    }

    /* ---------------- Init ---------------- */

    function Init() {
        BuildUi();
        lastKey = DocKey();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", Init);
    else Init();

    window.PdfFind = {
        open: OpenFind,
        close: CloseFind,
        getState() {
            return {
                open: state.open,
                query: state.query,
                total: state.matches.length,
                active: state.active,
                forcedCanvas: state.forcedCanvas,
                matches: state.matches.map((m) => ({ page: m.page, start: m.start, end: m.end })),
            };
        },
    };
})();
