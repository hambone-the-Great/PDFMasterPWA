/*
 * PDF Master — Mobile PDF.js viewer (HAM-26)
 *
 * Desktop browsers with a built-in PDF viewer keep the native <object type="application/pdf">.
 * Mobile/tablet browsers (Android Chrome has no inline PDF renderer; iOS/iPadOS Safari only
 * shows the first page inline) and any browser where navigator.pdfViewerEnabled === false use
 * this canvas viewer instead. Mozilla PDF.js (self-hosted under /vendor/pdfjs/, Apache-2.0) is
 * lazy-loaded only when this viewer is first needed, so desktop users never download it.
 */
(function () {
    "use strict";

    const PDFJS_SRC = "/vendor/pdfjs/pdf.min.js";
    const PDFJS_WORKER_SRC = "/vendor/pdfjs/pdf.worker.min.js";
    const MAX_DPR = 2;
    const MIN_ZOOM = 25;
    const MAX_ZOOM = 400;
    const ZOOM_STEP = 25;
    const PAGE_GAP = 14;      // vertical gap between pages (px)
    const SIDE_PAD = 0;       // horizontal padding inside the page stack (px)
    const LAZY_MARGIN = "400px 0px";
    const KEEP_MARGIN_PX = 1600; // pages farther than this from the viewport release their canvas

    let loaderPromise = null;
    let active = null; // current viewer instance

    /* ---------------- Detection ---------------- */

    function IsMobileOrTabletBrowser() {
        const ua = navigator.userAgent || "";
        if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
        // iPadOS 13+ Safari reports itself as desktop Macintosh but is a touch device.
        if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;
        // Chromium UA-CH mobile hint.
        if (navigator.userAgentData && navigator.userAgentData.mobile === true) return true;
        return false;
    }

    function ShouldUseCanvasViewer() {
        if (navigator.pdfViewerEnabled === false) return true;
        return IsMobileOrTabletBrowser();
    }

    /* ---------------- Lazy loader ---------------- */

    function LoadPdfJs() {
        if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
        if (loaderPromise) return loaderPromise;
        loaderPromise = new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = PDFJS_SRC;
            s.async = true;
            s.onload = () => {
                if (!window.pdfjsLib) {
                    loaderPromise = null;
                    reject(new Error("PDF.js loaded but pdfjsLib is missing."));
                    return;
                }
                try {
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_SRC;
                } catch (e) {}
                resolve(window.pdfjsLib);
            };
            s.onerror = () => {
                loaderPromise = null;
                s.remove();
                reject(new Error("Could not load the PDF preview library."));
            };
            document.head.appendChild(s);
        });
        return loaderPromise;
    }

    /* ---------------- Helpers ---------------- */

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
        throw new Error("No PDF data available for preview.");
    }

    function IsPasswordError(err) {
        if (!err) return false;
        if (err.name === "PasswordException") return true;
        return /password/i.test(String(err.message || err));
    }

    function IsCancelled(err) {
        return !!err && (err.name === "RenderingCancelledException" || /cancel/i.test(String(err.message || "")));
    }

    function Clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    /* ---------------- Viewer instance ---------------- */

    class CanvasViewer {
        constructor(container, pdf, displayName) {
            this.container = container;
            this.pdf = pdf;
            this.displayName = displayName || "PDF";
            this.blobUrl = pdf && pdf.BlobUrl ? pdf.BlobUrl : "";
            this.doc = null;
            this.loadingTask = null;
            this.pages = [];
            this.destroyed = false;
            this.zoomMode = "fit-width"; // "fit-width" | "fit-page" | "percent"
            this.zoomPct = 100;
            this.observer = null;
            this.resizeObserver = null;
            this.resizeTimer = 0;
            this.lastWidth = 0;
            this.visible = new Set();
        }

        BuildShell() {
            const c = this.container;
            c.innerHTML = "";
            c.classList.add("mpv-host");

            const root = document.createElement("div");
            root.className = "mpv";
            root.setAttribute("role", "region");
            root.setAttribute("aria-label", "PDF preview: " + this.displayName);

            const bar = document.createElement("div");
            bar.className = "mpv-bar";
            bar.setAttribute("role", "toolbar");
            bar.setAttribute("aria-label", "Preview zoom");
            bar.innerHTML =
                '<button type="button" class="mpv-btn" data-mpv="out" aria-label="Zoom out" title="Zoom out">&#8722;</button>' +
                '<span class="mpv-zoom" data-mpv="label" aria-live="polite">Fit</span>' +
                '<button type="button" class="mpv-btn" data-mpv="in" aria-label="Zoom in" title="Zoom in">+</button>' +
                '<span class="mpv-sep" aria-hidden="true"></span>' +
                '<button type="button" class="mpv-btn mpv-text" data-mpv="fitw" title="Fit width">Width</button>' +
                '<button type="button" class="mpv-btn mpv-text" data-mpv="fitp" title="Fit page">Page</button>' +
                '<span class="mpv-sep" aria-hidden="true"></span>' +
                '<button type="button" class="mpv-btn mpv-text" data-mpv="open" title="Open PDF in your device viewer">Open</button>';
            bar.addEventListener("click", (e) => {
                const btn = e.target.closest("[data-mpv]");
                if (!btn || this.destroyed) return;
                const act = btn.getAttribute("data-mpv");
                if (act === "in") this.ZoomBy(ZOOM_STEP);
                else if (act === "out") this.ZoomBy(-ZOOM_STEP);
                else if (act === "fitw") this.SetFitWidth();
                else if (act === "fitp") this.SetFitPage();
                else if (act === "open") this.OpenExternally();
            });

            const stack = document.createElement("div");
            stack.className = "mpv-pages";

            const status = document.createElement("div");
            status.className = "mpv-status";
            status.textContent = "Loading preview…";

            root.appendChild(bar);
            root.appendChild(status);
            root.appendChild(stack);
            c.appendChild(root);

            this.root = root;
            this.bar = bar;
            this.stack = stack;
            this.status = status;
        }

        async Open() {
            this.BuildShell();
            try {
                const pdfjsLib = await LoadPdfJs();
                if (this.destroyed) return;
                const bytes = await GetPdfBytes(this.pdf);
                if (this.destroyed) return;
                this.loadingTask = pdfjsLib.getDocument({
                    data: bytes,
                    isEvalSupported: false,
                    // Don't prompt; password-protected files get the fallback card instead.
                });
                const doc = await this.loadingTask.promise;
                if (this.destroyed) {
                    try { await doc.destroy(); } catch (e) {}
                    return;
                }
                this.doc = doc;
                await this.BuildPages();
            } catch (err) {
                if (this.destroyed) return;
                this.ShowFallback(err);
            }
        }

        async BuildPages() {
            const n = this.doc.numPages;
            this.stack.innerHTML = "";
            this.pages = [];

            this.observer = new IntersectionObserver((entries) => this.OnIntersect(entries), {
                root: null,
                rootMargin: LAZY_MARGIN,
                threshold: 0.01,
            });

            for (let i = 1; i <= n; i++) {
                const page = await this.doc.getPage(i);
                if (this.destroyed) return;
                const vp = page.getViewport({ scale: 1 });
                const wrap = document.createElement("div");
                wrap.className = "mpv-page";
                wrap.dataset.page = String(i);
                wrap.setAttribute("aria-label", "Page " + i + " of " + n);

                const pill = document.createElement("div");
                pill.className = "mpv-pill";
                pill.textContent = "Page " + i + " of " + n;

                wrap.appendChild(pill);
                this.stack.appendChild(wrap);

                const entry = {
                    num: i,
                    page,
                    baseW: vp.width,
                    baseH: vp.height,
                    wrap,
                    canvas: null,
                    task: null,
                    renderedScale: 0,
                    state: "idle", // idle | rendering | rendered
                    cssW: 0,
                    cssH: 0,
                };
                this.pages.push(entry);
                this.observer.observe(wrap);
            }

            if (this.status) { this.status.remove(); this.status = null; }
            this.Layout();
            this.UpdateBar();

            if (typeof ResizeObserver === "function") {
                this.lastWidth = this.AvailableWidth();
                this.resizeObserver = new ResizeObserver(() => {
                    if (this.destroyed) return;
                    clearTimeout(this.resizeTimer);
                    this.resizeTimer = setTimeout(() => {
                        const w = this.AvailableWidth();
                        if (Math.abs(w - this.lastWidth) < 1) return;
                        this.lastWidth = w;
                        this.Layout();
                    }, 120);
                });
                this.resizeObserver.observe(this.container);
            }
        }

        AvailableWidth() {
            const w = this.container.clientWidth || this.root.clientWidth || window.innerWidth;
            return Math.max(80, w - SIDE_PAD * 2);
        }

        AvailableHeight() {
            const stage = this.container.closest(".stage");
            const h = stage ? stage.clientHeight : window.innerHeight;
            return Math.max(120, h - (this.bar ? this.bar.offsetHeight : 0) - PAGE_GAP * 2 - 8);
        }

        ScaleFor(p) {
            if (this.zoomMode === "percent") return this.zoomPct / 100;
            const fitW = this.AvailableWidth() / p.baseW;
            if (this.zoomMode === "fit-page") {
                return Math.min(fitW, this.AvailableHeight() / p.baseH);
            }
            return fitW;
        }

        Layout() {
            if (this.destroyed) return;
            for (const p of this.pages) {
                const scale = this.ScaleFor(p);
                const cssW = Math.max(1, Math.floor(p.baseW * scale));
                const cssH = Math.max(1, Math.floor(p.baseH * scale));
                if (cssW !== p.cssW || cssH !== p.cssH) {
                    p.cssW = cssW;
                    p.cssH = cssH;
                    p.wrap.style.width = cssW + "px";
                    p.wrap.style.height = cssH + "px";
                    if (p.canvas) {
                        // Keep the old bitmap stretched until the crisp re-render finishes.
                        p.canvas.style.width = cssW + "px";
                        p.canvas.style.height = cssH + "px";
                    }
                    p.renderedScale = 0;
                }
            }
            this.RenderVisible();
        }

        OnIntersect(entries) {
            if (this.destroyed) return;
            for (const en of entries) {
                const idx = parseInt(en.target.dataset.page, 10) - 1;
                const p = this.pages[idx];
                if (!p) continue;
                if (en.isIntersecting) {
                    this.visible.add(p);
                    this.RenderPage(p);
                } else {
                    this.visible.delete(p);
                }
            }
            this.ReleaseFarPages();
        }

        RenderVisible() {
            for (const p of this.visible) this.RenderPage(p);
            // Fallback if IntersectionObserver hasn't fired yet: render the first pages.
            if (this.visible.size === 0) {
                for (const p of this.pages.slice(0, 2)) this.RenderPage(p);
            }
        }

        async RenderPage(p) {
            if (this.destroyed || !p.cssW) return;
            const scale = p.cssW / p.baseW;
            if (p.state === "rendered" && Math.abs(p.renderedScale - scale) < 0.0001) return;
            if (p.state === "rendering" && p.task) {
                try { p.task.cancel(); } catch (e) {}
            }
            const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
            const canvas = document.createElement("canvas");
            canvas.className = "mpv-canvas";
            canvas.width = Math.max(1, Math.floor(p.cssW * dpr));
            canvas.height = Math.max(1, Math.floor(p.cssH * dpr));
            canvas.style.width = p.cssW + "px";
            canvas.style.height = p.cssH + "px";
            canvas.setAttribute("role", "img");
            canvas.setAttribute("aria-label", "Page " + p.num);

            const viewport = p.page.getViewport({ scale: scale * dpr });
            p.state = "rendering";
            let task;
            try {
                task = p.page.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport });
            } catch (err) {
                p.state = "idle";
                return;
            }
            p.task = task;
            try {
                await task.promise;
            } catch (err) {
                if (p.task === task) p.task = null;
                if (IsCancelled(err) || this.destroyed) return;
                p.state = "idle";
                if (window.PDFMaster && PDFMaster.LogError) PDFMaster.LogError(err);
                return;
            }
            if (p.task !== task || this.destroyed) return; // superseded
            p.task = null;
            if (p.canvas && p.canvas !== canvas) this.DropCanvas(p.canvas);
            p.canvas = canvas;
            p.renderedScale = scale;
            p.state = "rendered";
            p.wrap.insertBefore(canvas, p.wrap.firstChild);
            p.wrap.classList.add("is-rendered");
        }

        DropCanvas(canvas) {
            try { canvas.width = 0; canvas.height = 0; } catch (e) {}
            if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        }

        ReleaseFarPages() {
            const vh = window.innerHeight || 800;
            for (const p of this.pages) {
                if (!p.canvas || this.visible.has(p)) continue;
                const r = p.wrap.getBoundingClientRect();
                if (r.bottom < -KEEP_MARGIN_PX || r.top > vh + KEEP_MARGIN_PX) {
                    if (p.task) { try { p.task.cancel(); } catch (e) {} p.task = null; }
                    this.DropCanvas(p.canvas);
                    p.canvas = null;
                    p.state = "idle";
                    p.renderedScale = 0;
                    p.wrap.classList.remove("is-rendered");
                }
            }
        }

        /* ---- Zoom ---- */

        CurrentEffectivePct() {
            if (this.zoomMode === "percent") return this.zoomPct;
            const p = this.pages[0];
            if (!p) return 100;
            return Math.round(this.ScaleFor(p) * 100);
        }

        SetPercent(pct) {
            this.zoomMode = "percent";
            this.zoomPct = Clamp(Math.round(pct), MIN_ZOOM, MAX_ZOOM);
            this.Layout();
            this.UpdateBar();
        }

        ZoomBy(delta) {
            const base = this.CurrentEffectivePct();
            this.SetPercent(base + delta);
        }

        SetFitWidth() {
            this.zoomMode = "fit-width";
            this.zoomPct = 100;
            this.Layout();
            this.UpdateBar();
        }

        SetFitPage() {
            this.zoomMode = "fit-page";
            this.zoomPct = 100;
            this.Layout();
            this.UpdateBar();
            const first = this.pages.find((p) => this.visible.has(p)) || this.pages[0];
            if (first) first.wrap.scrollIntoView({ block: "nearest", inline: "nearest" });
        }

        UpdateBar() {
            if (!this.bar) return;
            const label = this.bar.querySelector('[data-mpv="label"]');
            if (label) {
                label.textContent = this.zoomMode === "fit-width" ? "Fit" : this.zoomMode === "fit-page" ? "Page" : this.zoomPct + "%";
            }
            const fw = this.bar.querySelector('[data-mpv="fitw"]');
            const fp = this.bar.querySelector('[data-mpv="fitp"]');
            if (fw) fw.setAttribute("aria-pressed", this.zoomMode === "fit-width" ? "true" : "false");
            if (fp) fp.setAttribute("aria-pressed", this.zoomMode === "fit-page" ? "true" : "false");
        }

        OpenExternally() {
            const url = this.blobUrl || (this.pdf && this.pdf.BlobUrl);
            if (!url) return;
            const win = window.open(url, "_blank", "noopener");
            if (!win) {
                const a = document.createElement("a");
                a.href = url;
                a.download = this.displayName;
                a.rel = "noopener";
                document.body.appendChild(a);
                a.click();
                a.remove();
            }
        }

        ShowFallback(err) {
            const password = IsPasswordError(err);
            if (!password && window.PDFMaster && PDFMaster.LogError) PDFMaster.LogError(err);
            if (this.status) { this.status.remove(); this.status = null; }
            if (this.bar) this.bar.hidden = true;
            this.stack.innerHTML = "";

            const card = document.createElement("div");
            card.className = "mpv-fallback";
            card.setAttribute("role", "status");

            const icon = document.createElement("div");
            icon.className = "mpv-fallback-icon";
            icon.setAttribute("aria-hidden", "true");
            icon.innerHTML = password
                ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
                : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>';

            const h = document.createElement("h3");
            h.textContent = password ? "This PDF is password-protected" : "Preview unavailable";

            const p = document.createElement("p");
            p.textContent = password
                ? "Encrypted PDFs can't be previewed here. Open it in your device's PDF viewer to enter the password. Saving, renaming, and deleting still work."
                : "This PDF couldn't be drawn in the preview (" + String((err && err.message) || err || "unknown error") + "). You can still open it in your device's PDF viewer.";

            const name = document.createElement("div");
            name.className = "mpv-fallback-name";
            name.textContent = this.displayName;

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mpv-open-btn";
            btn.textContent = "Open PDF";
            btn.addEventListener("click", () => this.OpenExternally());

            card.appendChild(icon);
            card.appendChild(h);
            card.appendChild(name);
            card.appendChild(p);
            card.appendChild(btn);
            this.stack.appendChild(card);
            this.fallbackShown = true;
        }

        Destroy() {
            if (this.destroyed) return;
            this.destroyed = true;
            clearTimeout(this.resizeTimer);
            if (this.observer) { try { this.observer.disconnect(); } catch (e) {} this.observer = null; }
            if (this.resizeObserver) { try { this.resizeObserver.disconnect(); } catch (e) {} this.resizeObserver = null; }
            for (const p of this.pages) {
                if (p.task) { try { p.task.cancel(); } catch (e) {} p.task = null; }
                if (p.canvas) { this.DropCanvas(p.canvas); p.canvas = null; }
                try { p.page.cleanup(); } catch (e) {}
            }
            this.pages = [];
            this.visible.clear();
            const doc = this.doc;
            const lt = this.loadingTask;
            this.doc = null;
            this.loadingTask = null;
            (async () => {
                try {
                    if (doc) await doc.destroy();
                    else if (lt) await lt.destroy();
                } catch (e) {}
            })();
            if (this.container) {
                this.container.classList.remove("mpv-host");
                if (this.root && this.root.parentNode === this.container) this.container.removeChild(this.root);
            }
        }
    }

    /* ---------------- Public API ---------------- */

    const MobilePdfViewer = {
        ShouldUse: ShouldUseCanvasViewer,
        IsMobileOrTablet: IsMobileOrTabletBrowser,
        LoadPdfJs,

        IsActive() { return !!active && !active.destroyed; },

        async Open(container, pdf, displayName) {
            this.Close();
            const viewer = new CanvasViewer(container, pdf, displayName);
            active = viewer;
            await viewer.Open();
        },

        Close() {
            if (active) {
                active.Destroy();
                active = null;
            }
        },

        /* Hooks used by PageUI zoom controls. Return true when handled. */
        SetZoomPercent(pct) {
            if (!this.IsActive()) return false;
            active.SetPercent(pct);
            return true;
        },
        SetFitWidth() {
            if (!this.IsActive()) return false;
            active.SetFitWidth();
            return true;
        },
        SetFitPage() {
            if (!this.IsActive()) return false;
            active.SetFitPage();
            return true;
        },
        Reload() {
            if (!this.IsActive()) return false;
            active.Layout();
            return true;
        },
        /* [Harold] Find in Page hooks: read-only access to the live PDF.js document and
           its page stack so the search overlay can align with the rendered canvases. */
        GetDocument() {
            if (!this.IsActive() || active.fallbackShown) return null;
            return active.doc || null;
        },
        GetPageElement(num) {
            if (!this.IsActive()) return null;
            const p = active.pages[num - 1];
            return p ? p.wrap : null;
        },
        GetPageCount() {
            return this.IsActive() ? active.pages.length : 0;
        },

        GetState() {
            if (!this.IsActive()) return null;
            return {
                pages: active.pages.length,
                zoomMode: active.zoomMode,
                zoomPct: active.zoomPct,
                fallback: !!active.fallbackShown,
                rendered: active.pages.filter((p) => p.state === "rendered").length,
            };
        },
    };

    window.MobilePdfViewer = MobilePdfViewer;
})();
