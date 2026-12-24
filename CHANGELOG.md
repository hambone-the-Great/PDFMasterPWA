## 2026-12-23 — [Harold] Legacy pdfmaster.azurewebsites.net Deprecation (sw v25)
- `web.config`: added an IIS URL Rewrite rule that 301-redirects (`redirectType="Permanent"`, `appendQueryString="true"`) any request whose `HTTP_HOST` ends in `.azurewebsites.net` (case-insensitive) to `https://pdf-master.org/{path}`, preserving path and query string. `/sw.js` and `/manifest.json` are exempt so installed PWAs on the old address can still fetch the final Service Worker update. An outbound rule adds `X-Robots-Tag: noindex` to responses still served from `*.azurewebsites.net` (exempt files or a soft-banner phase); `pdf-master.org` responses are never tagged. Existing `staticContent` settings (disabled client cache, `.json` MIME type) are unchanged.
- New `scripts/domain-redirect.js`, loaded early in `<head>` of `index.htm` (external file, no inline code; all banner DOM built with `createElement`/`textContent`). It does nothing unless `location.hostname` ends with `.azurewebsites.net`, so localhost, 127.0.0.1, and pdf-master.org are unaffected. A top-of-file `MODE` flag selects `"redirect"` (default) or `"banner"`; `CANONICAL_ORIGIN` is hardcoded to `https://pdf-master.org`, so no URL input can redirect anywhere else.
- Redirect mode: unregisters Service Workers on the old origin, clears its Cache Storage, then `location.replace()`s to the same path, query, and hash on `https://pdf-master.org`, with a 2.5 s timeout so a slow unregister never blocks the redirect. `scripts/sw-update.js` skips re-registering the Service Worker while that redirect is in progress.
- Banner mode: shows a dismissible notice at the top of the page ("PDF Master has moved to pdf-master.org. Please update your bookmarks. PDFs saved on this old address stay in this browser and won't appear on pdf-master.org.") with a "Go to pdf-master.org" link that keeps the current path, query, and hash, and a close button (dismissed for the browser session). Styled with theme variables for Dark and Light, with a stacked layout on mobile.
- QA review follow-up (Hilda), installed v24 PWAs on the old address: once the server 301 is live, a v24 Service Worker keeps serving its cached `index.htm`, and the new v25 `sw.js` (exempt from the 301) would fail to install because its precache requests are redirected to `pdf-master.org`, so v24 would stay active forever. `sw.js` now detects the legacy host (`IS_LEGACY_AZURE_HOST`, hostname ends in `.azurewebsites.net`) and acts as a one-time breakout worker there: on install it skips precaching and calls `skipWaiting()`; on activate it deletes all caches, claims clients, unregisters itself, and moves every open window to `https://pdf-master.org` (same path and query). Because browsers reject cross-origin `client.navigate()`, it falls back to reloading the window on the old address, which the IIS 301 sends to `pdf-master.org`. Its fetch handler never serves cached responses on the old host, so requests pass through to the network and the 301. On `pdf-master.org` and localhost the Service Worker lifecycle is unchanged (still waits for "Update now").
- Banner-mode sync: `sw.js` has a matching top-of-file flag `LEGACY_REDIRECT_MODE = "redirect"; // "redirect" | "banner"`, and the `.azurewebsites.net` breakout (skip precache + `skipWaiting()`, clear caches, unregister, move windows to `pdf-master.org`, network-only fetch) only runs when `IS_LEGACY_AZURE_HOST && LEGACY_REDIRECT_MODE === "redirect"`. For a soft-banner phase, set `MODE = "banner"` in `scripts/domain-redirect.js` and `LEGACY_REDIRECT_MODE = "banner"` in `sw.js` together; the old host then keeps its normal Service Worker lifecycle and shows the banner. `scripts/domain-redirect.js` notes next to `MODE` that the two flags must stay in sync.
- Verified `<link rel="canonical" href="https://pdf-master.org/" />` is present on `index.htm` (unchanged).
- Precached `/scripts/domain-redirect.js` and bumped `sw.js` from `pdf-master-cache-v24` to `pdf-master-cache-v25`.

## 2026-12-23 — [Harold] Find in Page (Ctrl+F / Cmd+F) PDF text search (sw v24)
- Added a **Find** button (magnifying glass) to the viewer toolbar after Share, plus **Ctrl+F / Cmd+F** when a PDF is open (the browser's own find is left alone when no PDF is open). Before a PDF is open the button follows the existing unavailable pattern (`aria-disabled="true"` + `.is-disabled`, tooltip "Open a PDF to search its text").
- New `scripts/find-in-page.js`: floating Find bar (top-right on desktop, full-width under the zoom bar on mobile) with a search input, `Aa` match-case toggle, live `aria-live` counter (`2 / 14`), previous/next buttons, and close. `Enter` / `Shift+Enter` go to the next/previous match with wrap-around; `Esc` closes, clears highlights, and returns focus to the Find button.
- Search uses self-hosted PDF.js `page.getTextContent()`, extracted lazily and cached per document (cache dropped when the document is switched, reloaded, or closed; extraction stops if the document changes mid-way). Case-insensitive by default; matches words that PDF.js splits across text runs on the same line, and phrases across runs.
- Highlights are a percentage-positioned overlay on each canvas page, computed with `pdfjsLib.Util.transform(viewport.transform, item.transform)` and proportional substring offsets, so they stay aligned through zoom, rotate, and resize. The active match is orange with an outline; other matches are soft yellow (Dark and Light themes). The viewer jumps to the first match on or after the current page and scrolls the active match into view.
- Desktop built-in `<object>` viewer: while Find is open the document is shown in the PDF.js canvas viewer so highlights can be drawn; closing Find restores the built-in viewer. Mobile/tablet already use the canvas viewer.
- Scanned/image-only PDFs show "This PDF appears to be scanned or image-only — no searchable text was found."; zero-match queries show "No matches" / "No matches found for …". All DOM is built with `createElement`/`textContent` (no `innerHTML` of queries or PDF text).
- `scripts/mobile-pdf-viewer.js`: added read-only `GetDocument()`, `GetPageElement(num)`, and `GetPageCount()` hooks.
- Toolbar fit: on desktop 900–1359px the Find button is icon-only (tooltip + `aria-label`) with slightly tighter spacing so Fit and the page count stay visible at 1280px; on mobile the toolbar becomes a 5 + 5 + 5 grid so all 15 labels stay readable down to 340px. While Find is open on mobile, the page stack gets top padding so the Find bar doesn't cover the top of page 1.
- QA review follow-ups (Hilda): on desktop the Find bar (and its no-text notice) now sits below the canvas viewer's zoom pill (`Width | Page | Open`), repositioned on open, resize, and viewer changes. `Ctrl+F` / `Cmd+F` is ignored while Markup Studio (`#markupStudioOverlay`) is open, and while focus is in another text input, textarea, or editable element outside the Find bar (e.g. sidebar inline rename). `Esc` closes Find even when focus has moved outside the Find bar (unless another modal is open). If Find is closed while the desktop canvas viewer is still loading, the built-in viewer is restored once loading finishes. The Find input now has `maxlength="200"` and the placeholder "Find in PDF…"; whitespace-only queries are treated as empty (no matches, no "No matches" message); the Find button tooltip says `Cmd+F` on Mac and `Ctrl+F` elsewhere.
- Precached `/scripts/find-in-page.js` and bumped `sw.js` to `pdf-master-cache-v24`. No `.csproj` exists in this repo.

## 2026-12-23 — [Harold] pdf-master.org Custom Domain Migration & New Domain Launch Landing Page (sw v23)
- Updated every public `https://pdfmaster.azurewebsites.net` reference to `https://pdf-master.org`: `index.htm` (canonical, `og:url`, `og:image`, `og:image:secure_url`, `twitter:image`) and all 6 existing `share/*.htm` pages (`aes-256-protect`, `compress-pdf`, `native-share`, `no-app-store`, `pdf-to-images`, `zero-uploads`), including the visible browser-bar address text in the `no-app-store.htm` and `zero-uploads.htm` mockups. No other public HTML/JSON files referenced the Azure URL. Historical `CHANGELOG.md` entries were left untouched.
- Added `share/new-domain.htm` (canonical / `og:url` `https://pdf-master.org/share/new-domain.htm`, OG/Twitter image `share/share-new-domain.png`, 2400×1260) celebrating PDF Master's new home at `pdf-master.org`. It reuses the exact layout, inline CSS, meta tag set, top bar, trust strip, footer, and `/scripts/easter-egg.js` of the sibling share pages, with the headline "PDF Master has a new home.", a CSS browser-window hero showing a locked `https://pdf-master.org` address bar with an emerald `LIVE` badge and the full toolkit pills, highlight pills, and 3 feature cards (new home, complete local PDF studio, 100% private & free forever). Primary CTA "Open pdf-master.org →" links to `/`.
- Bumped `CACHE_NAME` in `sw.js` from `pdf-master-cache-v22` to `pdf-master-cache-v23` because precached `index.htm` changed (keeping `new Request(url, { cache: "reload" })`). Share pages are not precached.
- Linus's share/IG PNGs were not touched.

## 2026-12-20 — [Harold] Social Share Pages: Compress PDF & PDF to Images
- Added `share/compress-pdf.htm` (canonical `https://pdfmaster.azurewebsites.net/share/compress-pdf.htm`, OG/Twitter image `share/share-compress-pdf.png`, 2400×1260). It covers target-size compression (Under 100 MB, 25 MB, 10 MB, 5 MB, or Custom MB) with no DPI/quality trial-and-error, text that stays searchable & selectable, the large-file (>100 MB) disk picker, optional Grayscale / Strip metadata / Flatten fallback, and 100% local in-browser privacy with zero uploads, free, no account or watermark.
- Added `share/pdf-to-images.htm` (canonical `https://pdfmaster.azurewebsites.net/share/pdf-to-images.htm`, OG/Twitter image `share/share-pdf-to-images.png`, 2400×1260). It covers JPEG, PNG, or WebP export (quality slider for JPEG/WebP, lossless PNG), 72 / 150 / 300 DPI presets, All pages or custom Page ranges (`1-3, 5`), direct download for one page or an instant ZIP for multiple pages, and 100% local privacy with zero uploads, free, no account or watermark.
- Both pages reuse the exact layout, inline CSS, meta tag set, top bar, CTA (`/` "Open PDF Master →"), trust strip, footer, and `/scripts/easter-egg.js` of `share/native-share.htm` / `share/aes-256-protect.htm`. The hero visual is a CSS mock of the Compress PDF and PDF to Images dialogs, styled like the native-share sheet mock.
- No cross-links exist between the existing `share/*.htm` pages or from other site pages (no sitemap), so none were added. The service worker does not precache `share/` pages, so `sw.js` is unchanged.
- Linus's share/IG PNGs were not touched.

## 2026-12-20 — [Harold] UX Safety Pass: Confirmations, Button Availability & Large-Job Warnings (sw v22)
- Added a shared accessible Dark & Light confirmation modal module (`/scripts/confirm-modal.js`, loaded before `main.js` and precached in `sw.js`) with `role="dialog"`, `aria-modal`, focus trapping, and Escape / backdrop / × dismissal (Escape cancels only the confirmation without closing an underlying modal).
- **Merge confirmation:** Before merging, shows the document count, ordered list of document names with page counts (top-to-bottom merge order), and combined pages & file size. When a merge meets the large-job threshold (≥ 30 MB or ≥ 80 pages combined), the large-job warning is folded directly into the same modal so the user is never double-prompted.
- **Multi-document Rename confirmation:** Single-document rename stays frictionless; batch renaming 2+ checked documents shows a confirmation with count and an `old → new` filename preview before applying (Cancel returns to the rename dialog with the entered text intact).
- **Grayed-out unavailable toolbar & menu buttons + reliable tooltips:** Dynamically updates toolbar and menu availability on document add/remove/selection changes (`0`, `1`, `2+` selected). Uses `aria-disabled="true"` + `.is-disabled` styling instead of native `disabled` (and removed `pointer-events: none`) so desktop hover tooltips (`title`) and mobile tap hint toasts always work while blocking the action cleanly:
  - `0` documents: all document actions grayed out (`"Open or select a document first"`; Merge says `"Select 2 or more documents to merge"`).
  - `1` document: single-doc actions enabled; Merge grayed out (`"Select 2 or more documents to merge"`). Save Selected / Delete Selected stay grayed out until at least one document is checked.
  - `2+` documents: batch-capable actions (Rename, Rotate, Protect, Merge, Save Selected, Delete Selected) enabled; single-doc-only actions (Markup, Split, Compress, To Images, Save, Print, Share, and corresponding menu items) grayed out with exact tooltips (`"Select a single document to …"`).
- **Reusable Large-Job Warning (`confirmLargeJob`):** Warns before heavy local operations with file size, page count, and Cancel / Continue: Split (≥ 25 MB or ≥ 50 pages), Compress (≥ 25 MB or ≥ 50 pages), PDF to Images (≥ 25 pages selected, ≥ 15 pages at 300 DPI, or ≥ 25 MB), Rotate / Protect / Save as ZIP (≥ 30 MB or ≥ 80 pages combined), and Merge (≥ 30 MB or ≥ 80 pages combined, folded into the Merge modal).
- Precached `/scripts/confirm-modal.js` in `sw.js` and bumped `CACHE_NAME` from `pdf-master-cache-v21` to `pdf-master-cache-v22` (keeping `new Request(url, { cache: "reload" })`).

## 2026-12-20 — [Harold] PDF to Images (sw v21)
- Added a **To Images** toolbar button (#btnPdfToImages, next to **Compress**; full title "Export PDF pages as JPG, PNG, or WebP images") and a **PDF to Images** menu item (#btnPdfToImagesMenu). The module (/scripts/pdf-to-images.js) and its modal are lazy-loaded on the first click, and the modal matches the Compress modal's Dark & Light style (role="dialog", aria-modal, Escape / backdrop / x close, focus trap). The modal header shows the active document name, page count, and file size.
- Options: **Format** JPEG (default) / PNG (lossless, hides the quality slider) / WebP (shown when the browser can encode WebP), with a **Quality** slider from 60-100% (default 90%) for JPEG/WebP. **Resolution** presets are 72 DPI (Small / Web), 150 DPI (Standard, default), and 300 DPI (High / Print). **Pages** is All pages (default) or a Page range such as "1-3, 5", validated inline against 1..page count, with duplicates removed and pages sorted.
- Rendering runs one page at a time with self-hosted PDF.js (scale = dpi / 72) into canvas.toBlob(). Each canvas is zeroed and page.cleanup() runs after every page. Scale is clamped to a safe canvas size (max 16,000,000 px area, max 4096 px side), and the result notes the effective DPI when that happens.
- Output: 1 page downloads directly as <name>_page-<n>.jpg/.png/.webp. 2+ pages are bundled with the vendored fflate (zipSync, level 0) as <name>_images.zip, with zero-padded names such as <name>_page-01.jpg. The download starts automatically, and the result card keeps the Blob on its **Download** button. The card also shows pages exported, format/quality, DPI, output size, and elapsed time, plus **Export Again**. Live progress ("Rendering page 3 of 12...", "Packaging ZIP...") with a working **Cancel** that aborts the in-flight render and cleans up the PDF.js document.
- The toolbar button label is "To Images" on desktop and "Images" on mobile, so it does not run into the neighbouring "Compress" label in the 7-column mobile grid.
- Desktop toolbar padding/gaps tightened slightly so all 14 action buttons plus zoom and page count fit at 1280px. The mobile grid is now 7 + 7.
- Precached /scripts/pdf-to-images.js and bumped the service worker cache pdf-master-cache-v20 -> pdf-master-cache-v21 (install keeps new Request(url, { cache: "reload" })).

## 2026-12-20 — [Harold] Compress to Target Size (sw v20)
- Added a **Compress** toolbar button (`#btnCompress`, next to **Protect**) and a **Compress Document** menu item. The Compress module (`/scripts/compress.js`) and its modal are lazy-loaded on the first click, and the modal is built to match PDF Master's Dark & Light modal style.
- **Target Size** mode (default): presets **100 MB**, **25 MB**, **10 MB**, **5 MB**, plus a **Custom MB** input that accepts decimals such as 1 or 0.5. A lossless structural pass runs first (object streams, optional metadata/thumbnail stripping). If the file is still over target, embedded JPEG and 8-bit Flate RGB/Gray images are recompressed. The quality step is chosen by sampling the largest images and binary-searching a 12-step quality/size ladder, followed by one full pass and up to 2 corrective passes. Searchable text is preserved. CMYK, JPX, JBIG2, CCITT, masked/soft-mask, and tiny images are left untouched, and images are never upscaled.
- Grayscale output keeps `/ColorSpace /DeviceRGB`, because Canvas `toBlob('image/jpeg')` always writes a 3-component JPEG. The gray conversion is baked into the pixels, so PDF viewers render it correctly.
- **Preset** mode: **Lossless** / **Low** / **Medium** / **High**. Options: **Grayscale**, **Strip metadata** (on by default), and opt-in **Flatten pages to images** (PDF.js render to JPEG pages, with sample + binary search), used in Target mode only if keeping text can't reach the target.
- Live progress text and bar with a working **Cancel**. The result summary shows before → after size, % saved, and the quality/DPI used. `<name>_compressed.pdf` is added to the document list for results up to 60 MB; larger results are downloaded directly as a Blob. A "pick a large PDF from disk" option reads the file with `arrayBuffer()` and downloads the result directly, with no Base64 round-trip.
- Mobile toolbar grid is now 7 + 6 for the 13 buttons. Precached `/scripts/compress.js` (cache stays `pdf-master-cache-v20`, install keeps `new Request(url, { cache: "reload" })`).

## 2026-12-20 — [Harold] About Page & Site Feature Lists: Markup and Share; Unified Content Page Width (sw v20)
- `about.htm`: added a new **What PDF Master can do** card section (Linus's 2026 `.card-grid` / `.icon-badge` layout, theme-synced) listing Merge, Split & Rotate; **Markup** (Highlight, Underline, Pen, Arrow, Box, Circle, Text; 6 colors, 3 sizes, undo/redo; **Apply** burns markups into a new `<name>_Markup.pdf`); Image to PDF; Scan with Camera; AES-256 Password Protection; Save, Print & ZIP; and **Share** (native device share menu with the active PDF attached via the Web Share API, download fallback when a browser can't share files). Added "mark up" / "share" to the hero lead, "markup" / "share" to the privacy callout feature list, and "markup" to the PDF-LIB use list.
- `index.htm`: added "mark up" and "share" to the `description`, `og:description`, and `twitter:description` meta tags, and added **Markup** and **Share** to the empty-state feature strip.
- `manifest.json`: added "mark up" and "share" to `description`.
- `dependencies.htm`: pdf-lib now lists **Markup** (it burns markups into the PDF); PDF.js now lists **Markup Studio** and notes it is also lazy-loaded when Markup is opened on desktop (previously said mobile only).
- `share/aes-256-protect.htm`: added "mark up" / "share" to the meta/OG/Twitter descriptions and hero copy, added **Markup** and **Share** feature pills, and mentioned Markup and Share in the toolkit cards. `share/zero-uploads.htm`: added "markup" to the trust line.
- `user-instructions.htm` already documented Markup and Share (Hambone, sw v18/v19), so it was left unchanged.
- Bumped service worker cache to `pdf-master-cache-v20`.
- `styles/content.css`: unified the container width of all 8 content pages (About, App Info, Dependencies, Privacy, Terms, License, User Guide, Contact) to one shared **960px** content width (`max-width: calc(960px + 2 * var(--gutter))` on `.doc`). Previously Privacy, Terms, and License used the 760px `--measure`, About, App Info, Dependencies, and User Guide used `.doc-wide` (920px), and Contact used `.doc-contact` (1080px at ≥1000px), so the `.doc-tabs` bar and content left edge jumped when switching pages. Removed the `.doc-wide` and desktop `.doc-contact` width overrides, and matched `.site-footer-inner` to the same 960px width so the footer lines up with the content.

## 2026-12-20 — [Harold] Social Share Page: Native Device Sharing
- Added Linus's 4th social landing page `share/native-share.htm` (native device sharing: AirDrop, Nearby Share, Bluetooth, Signal, WhatsApp, Messenger, iMessage, Google Messages) and its `2400×1260` OG share card `share/share-native-share.png`, matching `zero-uploads.htm`, `aes-256-protect.htm`, and `no-app-store.htm`.
- Verified `canonical`, `og:url`, `og:image`, `og:image:secure_url`, and `twitter:image` URLs point to `https://pdfmaster.azurewebsites.net/share/...`, with `/scripts/easter-egg.js` included.

## 2026-12-20 — [Hambone] Native Share Button (sw v19)
- Added a direct **Share** button (`#btnShare`) to the toolbar next to **Save** and **Print**, disabled until a PDF is open. It opens the OS native share sheet with the active PDF attached via the Web Share API (`navigator.share({ files: [file] })`), so the document can be sent through email, messages, AirDrop, Nearby Share, or any installed app on Android, iPhone, iPad, macOS, and Windows.
- The PDF `File` is built synchronously from the in-memory bytes so `navigator.share()` runs inside the click's user activation (required by Safari/iOS and Chrome Android). Dismissing the share sheet (`AbortError`) is silent.
- Browsers without file sharing (e.g. Firefox desktop, Linux Chrome) fall back to downloading the active PDF with a friendly toast explaining that direct sharing isn't supported.
- The existing **⋯** menu **Share Document** item (now `#btnShareMenu`, renamed to avoid a duplicate `btnShare` id) now uses the same file-sharing logic and download fallback instead of sharing the app link when files can't be shared.
- Desktop toolbar in `styles/main.css`: reduced `.tb` horizontal padding from 10px to 9px (desktop widths ≥ 900px only) so the new **Share** button, zoom controls, and "N pp" page count still fit at 1280px wide without the toolbar scrolling sideways.
- Mobile toolbar grid in `styles/mobile.css` is now a symmetrical 6×2 layout with all 12 buttons one column each (removed `grid-column: span 2` from **Save**).
- Documented **Share** in `user-instructions.htm` and bumped service worker cache to `pdf-master-cache-v19` (install keeps `new Request(url, { cache: "reload" })`).

## 2026-12-20 — [Hambone] PDF Markup Studio v1 (sw v18)
- Added a full-bleed **Markup** tool (**Markup** button in the desktop toolbar and mobile action grid) with zero new third-party dependencies — lazy-loads self-hosted PDF.js (`/vendor/pdfjs/`) only when opened and burns markups into PDF bytes via `pdf-lib`.
- Supports **Pan/Scroll**, **Highlight** (translucent drag rectangle), **Underline** (Shift-snaps horizontal), **Freehand Pen**, **Arrow**, **Box**, **Circle/Oval**, and **Text** callouts (click/tap anywhere to type, Enter to place, drag to reposition).
- Includes 6 color swatches (Yellow, Crimson, Blue, Green, Black, White) with separate remembered defaults for Highlight (Yellow) vs ink tools (Crimson), `S` / `M` / `L` stroke & text sizing, **Undo** / **Redo** / **Clear**, Zoom (`−`, `Fit`, `+`), and keyboard shortcuts (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`, `Escape`).
- Accurate PDF coordinate burn-in via PDF.js `viewport.convertToPdfPoint()` (handles CropBox/MediaBox offsets and page rotations) and graceful WinAnsi text sanitization.
- Updated mobile toolbar grid in `styles/mobile.css` to a clean 6×2 layout (Save spans 2 columns) so all 11 toolbar buttons fit without an orphan row or horizontal overflow.
- Bumped service worker cache to `pdf-master-cache-v18` and precached `/scripts/markup.js` and `/styles/markup.css` (install keeps `new Request(url, { cache: "reload" })`).

## 2026-12-20 — [Hambone] Refreshed Manifest Screenshots in Dark and Light Mode (sw v17)
- Recaptured the PWA install screenshots from the current build, showing the transparent PDF Master header icon and the HiDPI mobile PDF.js viewer with its zoom bar and page badge.
- Added light mode screenshots: `images/screenshot-desktop-light.png` (`1280x800`) and `images/screenshot-mobile-light.png` (`780x1688`), alongside the refreshed dark mode `screenshot-desktop.png` and `screenshot-mobile.png`.
- `manifest.json`: added `"id": "/"`; `screenshots` now lists all 4 images (2 `wide` at `1280x800`, 2 `narrow` at `780x1688`) with labels naming dark or light mode.
- Bumped service worker cache to `pdf-master-cache-v17` and precached the two new light mode screenshots (install still uses `new Request(url, { cache: "reload" })`).

## 2026-12-20 — [Hambone] App Info & Updates Page

### 2026-12-20 — Transparent PDF Master Header Icon (sw v16)
- Removed the dark rounded-square background tile from the PDF Master SVG icon (`index.htm`, `images/pdf-master-mark.svg`, and all 8 info pages) so it blends cleanly on light mode as well as dark mode.
- Added theme-aware sheet outline (`--logo-sheet-stroke`) and shield cutout (`--logo-shield-stroke`) variables in `styles/main.css` and `styles/content.css` so the transparent icon stays crisp in both themes.
- Bumped service worker cache to `pdf-master-cache-v16`.

### 2026-12-20 — Bypass HTTP Cache on Service Worker Install (sw v15)
- Updated `sw.js` (`pdf-master-cache-v14` → `pdf-master-cache-v15`) to precache assets using `new Request(url, { cache: "reload" })`, preventing Chrome/Safari from copying stale HTML/JS/CSS out of the browser HTTP cache during a service worker update.
- Updated `web.config` to apply `<clientCache cacheControlMode="DisableCache" />` across static files so Azure IIS always sends `Cache-Control: no-cache` and browsers revalidate with `ETag` cleanly.

### Added
- `app-info.htm`: new **App Info & Updates** page (same design, Dark/Light theme sync, and in-iframe tabs as the other information pages). Shows **App Version**, **Build Date**, the live **Service Worker Version**, **Service Worker Status** (Active / Waiting update available / Installing / Not active), **PDF Viewer Mode** (Mobile PDF.js Canvas vs Native Browser Viewer, with `navigator.pdfViewerEnabled`), and **Connection** (Online / Offline).
- `scripts/app-version.js`: single source of truth for the App Version (`1.0.2026.12.20`) and build date.
- `scripts/app-info.js`: queries the running service worker live with `postMessage({ type: "GET_VERSION" })` over a `MessageChannel` (falls back to `caches.keys()` for older workers such as v13 that do not answer). **Check for Updates** calls `reg.update()`; if a new worker is waiting (already, or after it finishes installing) it posts `{ type: "SKIP_WAITING" }`, waits for `controllerchange` (6 s fallback), and reloads the top window so the update applies immediately, including when the page is open inside `#iframe_main`. When nothing is new it shows "You're up to date" with the App Version, Service Worker version, and check time. A secondary **Force Refresh (Clear Cache & Reload)** unregisters the service workers and deletes `pdf-master-cache-*` caches, then reloads; saved PDFs in IndexedDB are kept.
- Linked from the **⋯** menu (About section) as **App Info & Updates**, and from the tabs/footer of the other information pages.

### Changed
- `sw.js`: cache `pdf-master-cache-v13` → `pdf-master-cache-v14`; added a `GET_VERSION` message handler (replies `{ version: CACHE_NAME, shortVersion: "v14" }`); precaches `/app-info.htm`, `/scripts/app-version.js`, and `/scripts/app-info.js`. PDF.js stays runtime-cached only.
- `web.config`: added a `<location path="sw.js">` block with `<clientCache cacheControlMode="DisableCache" />` so browsers always revalidate `sw.js`.

## 2026-12-20 — [Hambone] Mobile PDF Preview with Self-Hosted PDF.js

### Fixed
- **Mobile PDF previews:** Android Chrome (which has no inline PDF renderer) and iOS/iPadOS Safari (which only shows the first page inline) now get a reliable, scrollable multi-page preview. Desktop browsers with a built-in PDF viewer keep the native `<object type="application/pdf">` preview and download **0 KB** of PDF.js.

### Added
- Self-hosted Mozilla **PDF.js v3.11.174** (legacy UMD build, Apache-2.0) under `vendor/pdfjs/` (`pdf.min.js` 377,116 bytes / ~104 KB gzipped, `pdf.worker.min.js` 1,133,660 bytes / ~297 KB gzipped, `LICENSE.txt`). Plain `.js` files, so no `web.config` MIME changes are needed on Azure IIS. `cmaps/` and `standard_fonts/` are not vendored; standard fonts fall back to device fonts.
- `scripts/mobile-pdf-viewer.js`: lazy-loads PDF.js only when a mobile preview is first needed (loader promise cached), renders a vertical stack of HiDPI canvases (devicePixelRatio capped at 2) with themed `Page N of M` pills, lazy-renders pages via `IntersectionObserver` (400px root margin) and releases far-away canvases. Includes a compact zoom bar (Zoom out / in, Fit Width, Fit Page, Open) because the desktop zoom controls are hidden below 900px. Desktop Zoom In / Zoom Out / Fit Width now rescale the canvas pages when the canvas viewer is active. Password-protected or unreadable PDFs show a themed fallback card with an **Open PDF** button. In-flight renders are cancelled and `pdfDoc.destroy()` is called when switching or removing documents.
- The canvas viewer is used when `navigator.pdfViewerEnabled === false` or on Android, iPhone, iPad, iPod, or iPadOS desktop-mode Safari (`Macintosh` with `maxTouchPoints > 1`).
- `dependencies.htm` lists PDF.js (self-hosted, Apache 2.0, lazy-loaded on mobile only).

### Changed
- `sw.js` cache `pdf-master-cache-v12` → `pdf-master-cache-v13`; precaches `scripts/mobile-pdf-viewer.js` only. The PDF.js files are not precached.

# Changelog

## 2026-12-19 — [Hambone] Signature Carlton Easter Egg

### Added
- `images/carlton.gif`: Marcus's signature animated dancing Carlton GIF (350x496, 771 KB), copied from the shared `/workspace/shared-assets/carlton.gif`.
- `scripts/easter-egg.js`: tiny vanilla JS helper (styles injected inline, zero dependencies). Adds an invisible 36x36 button fixed in the bottom-right corner (`opacity: 0`, `tabindex="-1"`, `aria-hidden="true"`, default cursor, `z-index: 35`, so it sits below toasts, modals, the Files drawer and the camera). Five clicks within a rolling 2.5-second window (the count resets after 2.5 s idle) open a frosted-glass overlay (`backdrop-filter: blur(12px)`, Dark/Light aware) with the Carlton GIF framed on a clean white rounded card and a subtle round Close button. Closes with the X, a backdrop click, or Escape. The GIF `src` is only set the first time the overlay opens, so it is never fetched on normal page loads.
- `index.htm`, `about.htm`, `contact.htm`, `dependencies.htm`, `license.htm`, `privacy.htm`, `terms.htm`, `user-instructions.htm`, and the 3 `share/*.htm` pages: load `/scripts/easter-egg.js` with `defer` (content pages also work inside the in-app iframe).

### Changed
- `sw.js`: cache version bumped to `pdf-master-cache-v12`; `/scripts/easter-egg.js` added to the precache list. `carlton.gif` is intentionally **not** precached (lazy-loaded on demand).


## 2026-12-19 — [Hambone] Save Selected & Delete Selected

### Changed
- `index.htm`: **Save All** is now **Save Selected** (`title="Save selected PDF(s)"`, `aria-label="Save Selected"`) and **Delete All** is now **Delete Selected** (`title="Delete selected PDFs"`, `aria-label="Delete Selected"`). Both buttons moved to their own row under the Documents title/count so the longer labels fit the 280px desktop sidebar and the mobile Files drawer (checked down to 340px) with no wrapping or overflow; the old desktop rule that turned Delete All into an icon-only button was removed, so the full "Delete Selected" label shows everywhere. The Delete confirmation dialog heading is now dynamic ("Delete 2 selected PDFs?" / "Delete 1 selected PDF?"), the body reads "Are you sure you want to delete the 2 selected PDFs? Unchecked documents are kept.", and the confirm button reads **Delete Selected**.
- `scripts/main.js`: **Save Selected** and **Delete Selected** are disabled (native `disabled` plus `aria-disabled="true"`) whenever 0 documents are checked, and enable as soon as 1+ are checked (row checkboxes, Shift+click, or Select All). The tri-state Select All checkbox keeps syncing after deletes.
- `scripts/main.js` **Save Selected**: saves only the checked documents. With exactly 1 checked, that PDF downloads directly as its own `.pdf` (live renamed name honored). With 2+ checked, the checked PDFs are bundled in sidebar order into `PDF-Master-Selected.zip` with the vendored `fflate` (lazy-loaded only then). With 0 checked it does nothing beyond a "Nothing selected" guard toast.
- `scripts/main.js` **Delete Selected**: after confirmation, deletes only the checked PDFs from IndexedDB and the list. If the PDF open in the viewer was deleted, the first remaining document opens (or the empty dropzone shows if none remain); if it was not selected, it stays open. Updates the document count, resets Select All, saves the document order, and shows a toast ("Deleted 2 PDFs" / "Deleted 1 PDF"). **Cancel**, the X, Escape, or the backdrop keeps everything.
- `scripts/PdfMaster.js`: comments updated (Save All -> Save Selected; ZIP name is passed in).
- `user-instructions.htm`, `about.htm`, `dependencies.htm`: references to "Save All" updated to "Save Selected" (and `PDF-Master-Selected.zip`). The marketing `share/` pages were left unchanged.
- `sw.js`: cache version bumped to `pdf-master-cache-v11`.


## 2026-12-19 — [Hambone] Unobtrusive Update Banner (BoozeTracker-style)

### Changed
- `sw.js`: a newly installed service worker no longer calls `self.skipWaiting()` on install. It installs and waits, so an open session is never interrupted or reloaded mid-task. Added a `message` handler that calls `self.skipWaiting()` only when the page posts `{ type: "SKIP_WAITING" }` (when the user taps **Update now**). Cache version bumped to `pdf-master-cache-v10`; `/scripts/sw-update.js` added to the precache list.
- `index.htm`: replaced the inline service worker registration script with `<script src="/scripts/sw-update.js" defer></script>`.

### Added
- `scripts/sw-update.js`: registers `/sw.js` with `{ scope: "/", updateViaCache: "none" }` and ports BoozeTracker's update lifecycle: detects a waiting worker via `reg.waiting` and `updatefound` -> `installed` (only when the page is already controlled, so a first install is silent); checks for updates when the worker is ready, when the app returns to the foreground (`visibilitychange`), on `pageshow`, on window `focus`, and every 20 minutes while visible, with network `reg.update()` calls throttled to once per 60 s (a worker that is already waiting is always surfaced). Shows a glossy frosted-glass banner, "A new version of PDF Master is ready." with **Update now** and **Later** (`role="status"`, `aria-live="polite"`). **Update now** posts `{ type: "SKIP_WAITING" }` to the waiting worker; `controllerchange` then reloads the page exactly once (the first controller claiming a fresh page does not reload). **Later** hides the banner for the current page session; it reappears on the next load or when the app returns to the foreground while the update is still waiting. The banner waits while a modal, the camera scanner, or the mobile Files drawer is open, or while typing in a field.
- `styles/main.css`: `.sw-update-banner` styles using PDF Master theme tokens for Obsidian Dark and Light, with a translucent blurred backdrop, specular rim and layered shadow, and a glossy crimson (`#E11D48` / `#BE123C`) **Update now** pill. The banner is a fixed toast centered just below the top bar and toolbar (position measured from the toolbar), so it never covers the toolbar; `z-index: 45` keeps it under the top-bar menu, Files drawer, modals, camera, and toasts. Wraps cleanly at 340px and respects `prefers-reduced-motion`. Zero external dependencies.

## 2026-12-19 — [Hambone] Social Share Landing Pages & Legacy Image Cleanup

### Added
- Added Linus's 3 social landing pages under `share/`: `share/zero-uploads.htm`, `share/aes-256-protect.htm`, and `share/no-app-store.htm`, with their `2400×1260` OG share cards `share/share-zero-uploads.png`, `share/share-aes-256-protect.png`, and `share/share-no-app-store.png`, and the app preview images `share/desktop-preview.png`, `share/mobile-preview.png`, and `share/protect-preview.png`. All `canonical`, `og:url`, `og:image`, and `twitter:image` URLs point to `https://pdfmaster.azurewebsites.net/share/...`, and every icon, image, and app link resolves (HTTP 200).

### Removed
- Deleted 9 unused legacy image files from `images/` that had zero references in any HTML, JS, CSS, `manifest.json`, `sw.js`, or `share/*.htm`: `pdf-master-512.png`, `pdf-master-icon.ico`, `pdf-master.png`, `logo-screenshot.png`, `pdf-master-android-screenshot.png`, `pdf-master-iphone-screenshot.png`, `pdf-master-laptop-screenshot.png`, `rtfm.png`, and `share.png`.
- Kept legacy files that are still listed in the `sw.js` precache (`pdf-256.ico`, `pdf-256.png`, `pdf-icon-480.png`, `pdf-icon.png`, `pdf-merge-icon.ico`, `pdf-protect-icon.ico`, `pdf-protect-logo.png`, `pdf-rotate-icon.ico`, `pdf-split-icon.ico`, `pdf-split-logo.png`), plus `refresh.xcf`, which is unreferenced but is an editor source file rather than an icon or screenshot.

## 2026-12-19 — [Hambone] 2026 Install Icons & Screenshots, Azure `.json` `web.config`, and Schuff Software Company Links

### Added
- New 2026 app install icons rendered from `images/pdf-master-mark.svg`: `images/icon-192.png` (192×192, `any`), `images/icon-512.png` (512×512, `any`), `images/icon-maskable-512.png` (512×512, `maskable`, mark scaled to 64% inside the safe zone on a solid `#0B0E14` background), and `images/apple-touch-icon.png` (180×180, solid `#0B0E14` background so iOS adds no black/white corners).
- Fresh install screenshots captured from the 2026 UI with three sample documents loaded (a lease agreement open in the viewer): `images/screenshot-desktop.png` (1280×800, `wide`) and `images/screenshot-mobile.png` (780×1688, 2× 390×844, `narrow`, fit-width).
- Minimal, secret-free `web.config` that registers the `.json` MIME type (`application/json`) so Azure App Service (Windows/IIS) serves `manifest.json` instead of returning 404. Contains no secrets and is identical for test and production.

### Changed
- `favicon.ico` replaced with a multi-size (16×16, 32×32, 48×48) ICO of the 2026 mark (previously the legacy PDF snowman icon).
- `index.htm` and all 7 content pages (`about.htm`, `dependencies.htm`, `privacy.htm`, `terms.htm`, `license.htm`, `contact.htm`, `user-instructions.htm`) now declare the 2026 SVG mark, `icon-192.png`, the new `favicon.ico`, and `apple-touch-icon.png` (content pages previously had no favicon links).
- `manifest.json`: `icons` now lists `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, and `pdf-master-mark.svg`; `screenshots` now lists the new desktop and mobile screenshots.
- `about.htm`: "Built by Schuff Software Company" heading and both body mentions of Schuff Software Company now link to `https://schuff-software.com/` (`target="_blank" rel="noopener noreferrer"`).
- `contact.htm`: "Schuff Software Company" under the email address now links to `https://schuff-software.com/`; the website link changed from `https://schuff.software` ("Schuff.Software") to `https://schuff-software.com/` ("schuff-software.com").
- Footer "© Schuff Software Company" on all 7 content pages now links to `https://schuff-software.com/`.
- `sw.js`: cache bumped to `pdf-master-cache-v9`; precaches the new icons and screenshots.

### Removed
- Removed legacy `pdf-master-512.png` from `manifest.json` and the legacy `pdf-master-android-screenshot.png`, `pdf-master-iphone-screenshot.png`, and `pdf-master-laptop-screenshot.png` from `manifest.json` and the `sw.js` precache. The legacy image files themselves are left in `images/` (now unreferenced).

### Fixed (icon refresh)
- Regenerated `images/icon-maskable-512.png` (512×512) and `images/apple-touch-icon.png` (180×180) as true full-bleed `#1B2130` → `#0B0E14` diagonal gradient squares with no inner rounded box or stroke, removing the nested rounded-square "double box" look. The white PDF document, crimson folded corner, and emerald shield checkmark are centered on the artwork bounds; the artwork is scaled to 0.78 on the maskable icon (fully inside the 80% Android safe circle) and 0.88 on the Apple touch icon.
- Removed the unused legacy top-hat `images/pdf-master.png` from the `sw.js` precache list (the file itself is left in `images/`).

## 2026-12-19 — [Harold] 2026 Content Pages Redesign & Audit Catches

### Added
- Replaced `styles/content.css` with the 2026 Dark/Light design system stylesheet (matching the Obsidian + PDF Crimson + Emerald trust tokens, WCAG AA contrast, responsive grids, sticky standalone nav, embedded `.doc-tabs` switcher, and print styles).
- Added zero-flash live theme synchronization (`data-theme` via `MutationObserver`, `localStorage`, and `postMessage` from `PageUI.ApplyTheme`) and `<meta name="viewport">` across all 7 content pages (`about.htm`, `dependencies.htm`, `privacy.htm`, `terms.htm`, `license.htm`, `contact.htm`, `user-instructions.htm`).
- Redesigned `user-instructions.htm` with 6 step-by-step workflow cards, keyboard hints, and a click-to-play YouTube facade (`youtube-nocookie.com`) so zero third-party Google/YouTube network requests fire on page load.

### Changed
- Updated `#iframe_main` background in `styles/main.css` from `#FFFFFF` to `var(--bg-app)` to eliminate white flashes when opening content pages in Dark mode.
- Updated `privacy.htm` with clean zero-trackers copy (removed legacy Google Analytics references).
- Fixed typos in `terms.htm` (`"commerical"` → `"commercial"`, `"owership"` → `"ownership"`) and structured it with numbered legal sections.
- Updated `contact.htm` to default `Include Error Log` to unchecked while preserving `mailto:marcus@schuff.software` and adding a live local IndexedDB error-log preview when ticked.
- Styled `license.htm` with `.license-doc`, jump-link TOC pills, and `.license-box` while preserving the verbatim GNU GPL v3 text and all anchor IDs.
- Bumped service worker cache in `sw.js` to `pdf-master-cache-v8`.

### Removed
- Retired unused debug page `orientation.htm` and removed it from the `sw.js` precache list.

## 2026-12-19 — Delete, Delete All, Zoom/Fit, and menu fixes

### Fixed
- **Deleting a PDF failed with "TypeError: PDFMaster.DeletePdfFromDB is not a function":** the document-list Delete button called `PDFMaster.DeletePdfFromDB`, but `scripts/PdfMaster.js` only defined `DeleteFromDB`. Added `DeletePdfFromDB(uuid)` (delegates to `DeleteFromDB`). Deleting a PDF now removes it from IndexedDB and the sidebar; if it was the active PDF, the nearest remaining document (the next one, or the previous one if it was last) is shown, and the empty state appears when none remain. The Undo toast still works.
- **Zoom (−, +, Fit) did not change the PDF:** the buttons only changed the CSS width of the viewer container, which moved the scrollbars but left Chrome's built-in PDF viewer rendering the page at the same size. Zoom now reloads the viewer with the PDF open parameters `#zoom=NN` (25%–400%, 10% steps), and **Fit** uses `#view=FitH` (fit width) and shows "Fit" in the zoom label. The viewer element is recreated because Chrome ignores a hash-only change on the same element.
- **Top-right menu was hidden behind content pages:** the About/Privacy/Terms/etc. viewer (`#iframeWrap`, z-index 35) sat above the top bar (z-index 30), so only the part of the dropdown overlapping the toolbar was visible. The top bar is now z-index 50, so every menu item is visible and clickable while a content page is open, and you can jump straight from one content page to another.

### Added
- **Delete All** button next to **Save All** in the Documents sidebar header (and in the mobile Files drawer header). It is disabled when no documents are open. On the 280px desktop sidebar it is a compact trash-icon button with a "Delete all documents" tooltip; the mobile drawer shows the full "Delete All" label.
- Confirmation dialog "Are you sure you want to delete all?" (styled like the other 2026 modals, not `window.confirm()`). **Cancel**, the X, Escape, or clicking the backdrop keeps every document; **Delete All** clears all documents from IndexedDB and the sidebar, returns to the empty state, resets the counts, and shows a toast.

### Changed
- Service worker cache bumped to `pdf-master-cache-v7`.

## 2026-12-19 — Picture → PDF fixes and Error Log access

### Fixed
- **Image → PDF only worked for JPEG files:** `PdfLibHelper.ImageToPdf` always called `pdfDoc.embedJpg`, so PNG, WebP, GIF, BMP, and files whose contents did not match their extension failed with `SOI not found in JPEG` ("Image conversion failed… Try a JPG or PNG file."). The real image type is now detected from the file's magic bytes (not the extension or `file.type`). JPEG and PNG are embedded directly; any other image the browser can decode (WebP, GIF, BMP, AVIF, …), and unusual JPEG/PNG variants that pdf-lib rejects, go through a browser-native `<canvas>` fallback (`createImageBitmap` / `Image.decode` → PNG) and are embedded with `embedPng`. Everything stays 100% local.
- **Camera Scan → Save as PDF always failed:** captured photos are PNG data URLs (`Scanned_Document.png`), which hit the same `embedJpg` bug. They now convert correctly.
- **Image placement:** `imgHeight` was initialized from `naturalWidth`, so portrait/tall images were not scaled to fit the page height and were distorted. Images are now scaled proportionally to fit a Letter page (with a small margin) and centered; the canvas fallback also honors EXIF orientation.
- **Error Log viewer always said "No errors recorded":** `PdfMaster.GetErrors()` used `new Promise(resolve, reject => { … })`, so the executor's parameter was named `reject` and `resolve(errors)` threw `ReferenceError: resolve is not defined`. The promise is now `new Promise((resolve, reject) => …)` and resolves with the stored errors.
- Dropping or pasting image files onto the app now converts them to PDF locally instead of showing "Please select PDF files".

### Added
- **Download Error Log** menu item in the top-right menu (desktop and mobile) that downloads `PDF-Master-Error-Log.txt` in one click. **View Error Log** → **Download Log (.txt)** still works and now lists the recorded errors.

### Changed
- Service worker cache bumped to `pdf-master-cache-v6`.
- Image conversion failure message no longer tells users to "Try a JPG or PNG file".

## 2026-12-19 — [Harold] 2026 PDF Master PWA UI/UX Redesign

### Added
- **2026 Document Studio UI (`index.htm`, `styles/main.css`, `styles/mobile.css`, `scripts/main.js`, `scripts/startup.js`):**
  - Dark obsidian default theme (`#0B0E14` / `#121620`) with PDF crimson/ruby accent (`#E11D48` / `#BE123C`), emerald privacy badges (`#34D399` / `#047857`), and a persistent Light theme toggle (`localStorage.pdfmaster_theme`, applied in `<head>` before paint to prevent flash).
  - Always-visible desktop toolbar (Create/Add, Edit/Transform, Output, Zoom & Page Count) and collapsible 280px left documents sidebar with drag handles, thumbnails, AES-256 lock badges, per-row Reload/Delete (with Undo toast), tri-state Select All, and Save All (ZIP).
  - Responsive mobile layout (`< 900px`, verified down to `340px`) with compact top bar, `Files (N)` slide-over drawer, and 2x5 action icon grid with zero horizontal overflow.
  - Inviting drag-and-drop empty state, full-window OS file drop overlay, and `Ctrl+V` PDF paste support.
  - Redesigned **Protect PDF (AES-256)** modal with eye toggles, 4-bar password strength meter, live match feedback, and default permissions locked to **Allow printing ON**, **Allow copying OFF**, and **Allow modifying OFF** (wired to `@pdfsmaller/pdf-encrypt`).
  - Redesigned **Split PDF**, **Rename** (plus inline double-click / `F2` rename), **Install App**, **Error Log**, and **Camera Scan** modals.
  - Frosted-glass toast notification stack (`window.Toast.show`) replacing all legacy `alert()` popups across `main.js`, `PdfMaster.js`, `PdfCommon.js`, `imageHelper.js`, `camera_class.js`, and `error-helper.js`.
  - Non-intrusive `Install App` pill in the top bar (and mobile menu) auto-hidden in standalone PWA mode and after `appinstalled`.
  - New `images/pdf-master-mark.svg` brand icon and `2400x1260` Open Graph social share card (`images/og-share-card.png`) with updated `og:*` and `name="twitter:*"` metadata.
  - Contact Support wired to `mailto:marcus@schuff.software?subject=PDF%20Master%20Support`.

### Preserved
- Retained 100% of existing client-side PDF features and prior uncommitted **rename-on-save** (`PageUI.GetSaveFileName()`, `PdfName` helpers) and **drag-and-drop reorder** fixes (whole `.docWrap` resolution, empty-space drop placement, safety net keeping rows inside `#myFiles`, `OrderIndex` persistence).

### Changed
- Updated `manifest.json` theme/background colors for the dark default and added SVG icon entry.
- Bumped `sw.js` cache version to `pdf-master-cache-v5` and added `/images/og-share-card.png` and `/images/pdf-master-mark.svg` to precache.


## 2026-12-19 — Rename-on-Save and Drag-and-Drop Reorder Fixes

### Fixed
- **Rename then Save downloaded the original file name:** Rename updated the tile label, the tile's `data-name`, and the IndexedDB record, but never the hidden `ActiveFileName` field that the Save button (bottom toolbar and File menu) used for the download name. It also stored the new name *without* `.pdf`. Rename now stores the name with `.pdf`, updates the tile, the label, `ActiveFileName` (when the renamed file is the one in the viewer), and IndexedDB (awaited, so a reload keeps the new name). Clicking a tile now takes the name from the tile's current `data-name` instead of the stale PDF object captured when the tile was created.
- **Save always uses the current name:** Both Save buttons now call `PageUI.GetSaveFileName()`, which looks up the document shown in the viewer by UUID and falls back to `ActiveFileName`. `Download` always saves with a safe name ending in `.pdf` (this also fixes camera/image imports, which were stored without `.pdf`).
- **Rename input handling:** Cancelling the prompt, or entering a blank/invalid name, no longer throws or renames. Invalid filename characters (`\ / : * ? " < > |`) are replaced with `_`, a typed `.pdf`/`.PDF` is not doubled, and names are shown as plain text (no HTML injection through `innerHTML`). Renaming with nothing selected now shows a message. The prompt suggests the current name when renaming a single file.
- **Derived names:** `_Rotated`, `_SPLIT_`, `_MERGED`, and `_Protected` names (and Save All ZIP entries) now strip `.pdf` case-insensitively through the shared `PdfName` helpers in `scripts/PdfCommon.js`.
- **Drag-and-drop reorder could make a tile disappear and leave a small file name without an icon below the icons:** The drop handler used `e.target.parentNode` as the target tile. When the drop landed on the tile itself (its padding or edges) rather than on its icon or label, that parent was `#myFiles`, so the dragged tile was removed from the list and inserted next to `#myFiles` inside `#fileExplorer`, where it lost its tile styling. The drop handler also assumed the drop target was always a child of a tile, did nothing useful for drops on empty list space, and detached the tile when dropped on itself in some cases. Tile drags now always resolve to the whole `.docWrap` (`closest(".docWrap")`), drops on a tile's icon, label, padding, or edges reorder whole tiles, drops on empty list space or gaps place the tile by pointer position, dropping a tile on itself does nothing, and a safety check keeps the dragged tile a direct child of `#myFiles`. `dragend` is now handled, so a cancelled drag restores the tile's opacity and the file-drop handlers. Ordering uses the live DOM order instead of possibly stale `data-index` values, and is saved to IndexedDB.
- **File drag-over overlay:** `Drag_Over` used `this.classList` inside an arrow function, which threw `Cannot read properties of undefined (reading 'add')` when files were dragged over the explorer. It now uses `PageUI.FileExplorer`.

### Changed
- Service worker cache bumped to `pdf-master-cache-v4` so clients pick up the updated scripts.
- Added a dashed outline style for the tile currently under a dragged tile.

## 2026-12-19 — 100% Client-Side PWA Conversion (from `Pdf-Lib-JS-branch`)

### Added
- **Client-side AES-256 PDF encryption (`ProtectLocal`):** Vendored self-hosted `@pdfsmaller/pdf-encrypt` 1.2.0 (`vendor/pdf-encrypt.umd.js`), lazy-loaded on Protect. Encrypts PDFs with AES-256 (user password, owner password, and print/copy/modify/annotate/fill-forms permissions) with zero server uploads.
- **Client-side Save All ZIP (`SaveAllLocal`):** Vendored self-hosted `fflate` 0.8.4 (`vendor/fflate.umd.js`), lazy-loaded on Save All. Zips all open PDFs in the browser and downloads `PDF-Master-Files.zip`.
- **Client-side error log export:** "Send Error Log" now downloads `PDF-Master-Error-Log.txt` locally instead of emailing via a backend handler.
