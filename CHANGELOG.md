# Changelog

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

### Changed
- **Contact page (`contact.htm`):** Replaced `/contact.ashx` POST with a client-side `mailto:marcus@schuff.software` link that pre-fills feedback details and optional recent error log entries.
- **Service Worker (`sw.js`):** Bumped cache to `pdf-master-cache-v3`, added `vendor/` assets and licenses to precache, cleaned up old caches on `activate`, and fixed menu "Clear Cache" / "Clear All" to clear all caches.
- **Local session IDs (`startup.js` / `PdfMaster.js`):** Replaced server `GetSessionId` calls with local `crypto.randomUUID()`.
- **Local PDF viewer (`main.js`):** Removed Google Docs Viewer upload fallback; always renders from local browser data.
- **Delete flow (`main.js`):** Fixed a bug where deleting the active PDF left the viewer blank and Save empty; Delete now selects and displays the nearest remaining PDF.
- **Docs & metadata:** Updated `about.htm` and `dependencies.htm` to reflect 100% in-browser processing (`pdf-lib`, `@pdfsmaller/pdf-encrypt`, `fflate`). Fixed `hreft` typo to `href="/favicon.ico"` in `index.htm`.

### Removed
- Stripped the entire C# / ASP.NET backend and broken Visual Studio references: `PDF-Master-PWA.sln`, `PDF-Master-PWA.csproj`, `SchuffSharp` and `PDF_Helper` references, `Global.asax*`, `PdfServices.asmx*`, `contact.ashx*`, `handler-upload.ashx*`, `handler-imgUpload.ashx*`, `lib/EmailHelper.cs`, `lib/ErrorLogger.cs`, `Properties/`, `packages.config`, `libman.json`.
- Removed `Web.config`, `Web.Debug.config`, and `Web.Release.config` (eliminating plaintext secrets from the working tree).
- Removed dead/unminified files (`ToDo.txt`, `test.htm`, `testing.htm`, unminified `scripts/pdf-lib.js`, `croppr.*`, `new-layout.css`) and the Cloudflare Web Analytics beacon from `index.htm`.
