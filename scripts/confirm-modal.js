/***********************************************
 *  PDF Master PWA — In-app confirmation dialogs
 *  Reusable accessible confirm modal + large-job warning.
 *  100% Client-Side Vanilla JS · CSP-safe (no inline handlers)
 ***********************************************/

"use strict";

(function () {
    const MB = 1024 * 1024;

    /* Large-job thresholds (a job is "large" when ANY listed limit is reached). */
    const LARGE_JOB_LIMITS = {
        split: { bytes: 25 * MB, pages: 50 },
        compress: { bytes: 25 * MB, pages: 50 },
        images: { bytes: 25 * MB, pages: 25, pages300: 15 },
        merge: { bytes: 30 * MB, pages: 80 },
        rotate: { bytes: 30 * MB, pages: 80 },
        protect: { bytes: 30 * MB, pages: 80 },
        zip: { bytes: 30 * MB, pages: 80 }
    };

    const ICONS = {
        merge: "#i-merge",
        rename: "#i-rename",
        warning: "#i-alert",
        split: "#i-split",
        compress: "#i-compress",
        images: "#i-to-images",
        rotate: "#i-rotate",
        protect: "#i-lock",
        zip: "#i-zip"
    };

    let backdrop = null;
    let current = null; // { resolve, previousModal, previousFocus, triggerFocus }

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    function icon(href) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "i");
        svg.setAttribute("aria-hidden", "true");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", href);
        svg.appendChild(use);
        return svg;
    }

    function build() {
        if (backdrop) return;
        backdrop = el("div", "backdrop confirm-backdrop");
        backdrop.id = "modalConfirm";
        backdrop.setAttribute("role", "dialog");
        backdrop.setAttribute("aria-modal", "true");
        backdrop.setAttribute("aria-labelledby", "confirmTitle");
        backdrop.setAttribute("aria-describedby", "confirmBody");

        const modal = el("div", "modal confirm-modal");

        const head = el("div", "m-head");
        const badge = el("div", "m-badge");
        badge.id = "confirmBadge";
        const titles = el("div", "confirm-titles");
        const h2 = el("h2", "", "");
        h2.id = "confirmTitle";
        const sub = el("p", "");
        sub.id = "confirmSubtitle";
        titles.appendChild(h2);
        titles.appendChild(sub);
        const close = el("button", "m-close");
        close.type = "button";
        close.id = "btnConfirmCloseX";
        close.setAttribute("aria-label", "Cancel");
        close.appendChild(icon("#i-x"));
        head.appendChild(badge);
        head.appendChild(titles);
        head.appendChild(close);

        const body = el("div", "m-body confirm-body");
        body.id = "confirmBody";

        const foot = el("div", "m-foot");
        const cancel = el("button", "btn-ghost", "Cancel");
        cancel.type = "button";
        cancel.id = "btnConfirmCancel";
        const ok = el("button", "btn-cta primary", "Continue");
        ok.type = "button";
        ok.id = "btnConfirmOk";
        foot.appendChild(cancel);
        foot.appendChild(ok);

        modal.appendChild(head);
        modal.appendChild(body);
        modal.appendChild(foot);
        backdrop.appendChild(modal);
        document.body.appendChild(backdrop);

        cancel.addEventListener("click", () => finish(false));
        close.addEventListener("click", () => finish(false));
        ok.addEventListener("click", () => finish(true));
        backdrop.addEventListener("click", (e) => {
            if (e.target === backdrop) finish(false);
        });

        // Escape cancels only this dialog (never the modal underneath, e.g. Split / Compress).
        document.addEventListener("keydown", (e) => {
            if (!current || e.key !== "Escape") return;
            e.preventDefault();
            e.stopImmediatePropagation();
            finish(false);
        }, true);

        // Keep Tab focus inside the dialog while it is open.
        backdrop.addEventListener("keydown", (e) => {
            if (e.key !== "Tab") return;
            const f = [...backdrop.querySelectorAll("button:not([disabled])")].filter((b) => b.offsetParent !== null);
            if (!f.length) return;
            const first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        });
    }

    function finish(result) {
        if (!current) return;
        const c = current;
        current = null;
        backdrop.classList.remove("open");
        if (typeof PageUI !== "undefined" && PageUI) {
            // Restore the modal that was open underneath (if any) so Escape keeps working for it.
            PageUI._activeModal = c.previousModal && c.previousModal.classList.contains("open") ? c.previousModal : null;
        }
        const target = c.triggerFocus && document.contains(c.triggerFocus) && c.triggerFocus.offsetParent !== null
            ? c.triggerFocus
            : (c.previousFocus && document.contains(c.previousFocus) ? c.previousFocus : null);
        if (target && typeof target.focus === "function") {
            try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
        }
        c.resolve(result);
    }

    /**
     * Show the in-app confirmation dialog.
     * opts: { title, subtitle, icon, tone: "default"|"warning", confirmLabel, cancelLabel,
     *         build(bodyEl), focus: "cancel"|"confirm" }
     * Resolves true (confirm) or false (cancel / Escape / backdrop / x).
     */
    function ask(opts) {
        opts = opts || {};
        build();
        if (current) finish(false);

        return new Promise((resolve) => {
            const badge = document.getElementById("confirmBadge");
            badge.innerHTML = "";
            badge.className = "m-badge" + (opts.tone === "warning" ? " m-badge-warning" : "");
            badge.appendChild(icon(ICONS[opts.icon] || ICONS.warning));

            document.getElementById("confirmTitle").textContent = opts.title || "Are you sure?";
            const sub = document.getElementById("confirmSubtitle");
            sub.textContent = opts.subtitle || "";
            sub.hidden = !opts.subtitle;
            backdrop.setAttribute("role", opts.tone === "warning" ? "alertdialog" : "dialog");

            const body = document.getElementById("confirmBody");
            body.innerHTML = "";
            if (typeof opts.build === "function") opts.build(body);

            const cancel = document.getElementById("btnConfirmCancel");
            const ok = document.getElementById("btnConfirmOk");
            cancel.textContent = opts.cancelLabel || "Cancel";
            ok.textContent = opts.confirmLabel || "Continue";

            const hasPageUI = typeof PageUI !== "undefined" && PageUI;
            const previousModal = hasPageUI ? PageUI._activeModal : null;
            const previousFocus = document.activeElement;
            current = { resolve, previousModal, previousFocus, triggerFocus: opts.returnFocus || null };

            backdrop.classList.add("open");
            if (hasPageUI) PageUI._activeModal = backdrop;
            const focusEl = opts.focus === "confirm" ? ok : cancel;
            setTimeout(() => { if (current) focusEl.focus({ preventScroll: true }); }, 20);
        });
    }

    /* ---------- small DOM helpers for dialog content ---------- */
    function summary(body, text) {
        body.appendChild(el("p", "confirm-summary", text));
    }

    function stats(body, items) {
        const dl = el("dl", "confirm-stats");
        items.filter(Boolean).forEach(([k, v]) => {
            const cell = el("div", "confirm-stat");
            cell.appendChild(el("dt", "", k));
            cell.appendChild(el("dd", "", v));
            dl.appendChild(cell);
        });
        body.appendChild(dl);
        return dl;
    }

    function list(body, label, rows) {
        if (label) body.appendChild(el("div", "confirm-list-label", label));
        const ol = el("ol", "confirm-list");
        ol.setAttribute("aria-label", label || "Documents");
        rows.forEach((r) => {
            const li = el("li", "confirm-list-item");
            if (typeof r === "string" || (r && r.name != null)) {
                const nm = typeof r === "string" ? r : r.name;
                const sp = el("span", "confirm-name trunc", nm);
                sp.title = nm;
                li.appendChild(sp);
            } else {
                const from = el("span", "confirm-name trunc", r.from);
                from.title = r.from;
                const arrow = el("span", "confirm-arrow", "→");
                arrow.setAttribute("aria-label", "renamed to");
                const to = el("span", "confirm-name confirm-name-new trunc", r.to);
                to.title = r.to;
                li.appendChild(from);
                li.appendChild(arrow);
                li.appendChild(to);
            }
            if (r && r.meta) li.appendChild(el("span", "confirm-meta", r.meta));
            ol.appendChild(li);
        });
        body.appendChild(ol);
        return ol;
    }

    function warningBanner(body, title, text) {
        const box = el("div", "confirm-warning");
        box.setAttribute("role", "note");
        const ic = el("span", "confirm-warning-icon");
        ic.appendChild(icon("#i-alert"));
        const txt = el("div", "confirm-warning-text");
        txt.appendChild(el("b", "", title));
        txt.appendChild(el("span", "", text));
        box.appendChild(ic);
        box.appendChild(txt);
        body.appendChild(box);
        return box;
    }

    function formatSize(bytes) {
        if (typeof formatBytes === "function") return formatBytes(bytes) || "0 B";
        if (!bytes) return "0 B";
        if (bytes < 1024) return bytes + " B";
        if (bytes < MB) return Math.round(bytes / 1024) + " KB";
        return (bytes / MB).toFixed(1) + " MB";
    }

    function pagesText(n) {
        n = Number(n) || 0;
        return n === 1 ? "1 page" : n + " pages";
    }

    /**
     * Returns a human reason string when the job crosses its large-job threshold, else "".
     * opts: { action, fileBytes, pageCount, dpi }
     */
    function largeJobReason(opts) {
        const limits = LARGE_JOB_LIMITS[opts.action];
        if (!limits) return "";
        const bytes = Number(opts.fileBytes) || 0;
        const pages = Number(opts.pageCount) || 0;
        const reasons = [];
        if (limits.bytes && bytes >= limits.bytes) reasons.push(formatSize(bytes));
        if (opts.action === "images") {
            if (Number(opts.dpi) >= 300 && pages >= limits.pages300) reasons.push(pagesText(pages) + " at 300 DPI");
            else if (pages >= limits.pages) reasons.push(pagesText(pages));
        } else if (limits.pages && pages >= limits.pages) {
            reasons.push(pagesText(pages));
        }
        return reasons.join(" · ");
    }

    function isLargeJob(opts) {
        return Boolean(largeJobReason(opts || {}));
    }

    const ACTION_LABELS = {
        split: "Split",
        compress: "Compress",
        images: "PDF to Images",
        merge: "Merge",
        rotate: "Rotate",
        protect: "Protect",
        zip: "Save as ZIP"
    };

    const LARGE_JOB_TEXT = "This is a large job. It is processed locally in your browser and may take a moment or briefly slow the page while it runs.";

    /**
     * Warn before a potentially slow job. Resolves true immediately when under the threshold,
     * otherwise shows the large-job warning and resolves true (Continue) or false (Cancel).
     * opts: { action, fileBytes, pageCount, dpi, detail, actionLabel, returnFocus }
     */
    async function confirmLargeJob(opts) {
        opts = opts || {};
        const reason = largeJobReason(opts);
        if (!reason) return true;
        const label = opts.actionLabel || ACTION_LABELS[opts.action] || "This job";
        return ask({
            title: "Large job: " + label,
            subtitle: reason,
            icon: "warning",
            tone: "warning",
            confirmLabel: "Continue",
            cancelLabel: "Cancel",
            returnFocus: opts.returnFocus,
            build(body) {
                stats(body, [
                    ["File size", opts.fileBytes ? formatSize(opts.fileBytes) : ""],
                    [opts.action === "images" ? "Pages to export" : "Pages", opts.pageCount ? pagesText(opts.pageCount) : ""],
                    opts.dpi ? ["Resolution", opts.dpi + " DPI"] : null
                ]);
                if (opts.detail) summary(body, opts.detail);
                warningBanner(body, "Large job", LARGE_JOB_TEXT);
            }
        });
    }

    window.PdfConfirm = {
        ask,
        confirmLargeJob,
        isLargeJob,
        largeJobReason,
        summary,
        stats,
        list,
        warningBanner,
        formatSize,
        pagesText,
        LARGE_JOB_LIMITS,
        LARGE_JOB_TEXT,
        isOpen() { return Boolean(current); }
    };
    window.confirmLargeJob = confirmLargeJob;
})();
