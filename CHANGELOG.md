# Changelog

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
