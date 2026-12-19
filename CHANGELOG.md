# Changelog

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
