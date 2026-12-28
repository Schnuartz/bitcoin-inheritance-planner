# ClavaStack – Bitcoin Inheritance Plan Tool

[![Live Demo](https://img.shields.io/badge/demo-clavastack.com-1e88e5)](https://clavastack.com/inheritance-planner)
[![License](https://img.shields.io/github/license/Schnuartz/bitcoin-inheritance-planner)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/Schnuartz/bitcoin-inheritance-planner)](https://github.com/Schnuartz/bitcoin-inheritance-planner/commits/master)
[![Open issues](https://img.shields.io/github/issues/Schnuartz/bitcoin-inheritance-planner)](https://github.com/Schnuartz/bitcoin-inheritance-planner/issues)
[![Stars](https://img.shields.io/github/stars/Schnuartz/bitcoin-inheritance-planner)](https://github.com/Schnuartz/bitcoin-inheritance-planner)

A local-first browser tool that walks Bitcoin holders through a structured
**inheritance plan** and turns it into a print-ready **PDF** (via the browser's print function).
A functional clone of the Marc Steiner inheritance-plan tool, styled with **Specter** branding and
the **ClavaStack** logo. The app itself is fully bilingual (EN/DE, switchable in the header).

![Screenshot of the ClavaStack Bitcoin Inheritance Plan tool](assets/screenshot-tool.png)

## Usage

1. Open `index.html` in a browser (Chrome recommended) - no build step required. Keep the `assets/`, `fonts/`, `diagram.js` and `diagram.css` beside it.
2. Fill out the wizard. Sections/devices you don't need can simply be toggled off.
3. On the summary screen, choose **Create & print PDF** for the detailed plan or **Compact PDF** for experienced readers. Both use the current plan and open the browser's print dialog.
4. Choose **"Save as PDF"** as the destination. Also works with the **"Margins: None"** print
   setting.

## Features

- **Modular wizard** – only the sections/devices you select end up in the PDF:
  - General information + trusted contacts (two contacts are prefilled; further contacts can be
    added; contact details and a relationship note are captured directly in the wizard; empty
    fields remain a blank handwriting line in the PDF)
  - Hardware wallets, seed backup locations, seals, smartcards and companion apps
  - Software wallets (computer & smartphone)
  - Online exchanges, incl. 2FA device
  - Password manager app
  - Multisig wallet (with co-signers)
- **Password-protected save & load** - wizard input can be saved as an **encrypted** file at the
  end and reloaded later to continue. Encryption uses **AES-256-GCM** (key derivation via
  PBKDF2-SHA256 with 600,000 iterations from a self-chosen password, through the Web Crypto API).
  The password is requested on save (with confirmation) and on load; a wrong password fails
  cleanly. Saving without a password is possible only after an explicit confirmation. Older,
  unencrypted plan files (including the legacy `{state: ...}` wrapper) can still be loaded; invalid
  files are rejected. *Without the password there is no recovery - keep the file and password
  safe/offline.*
- **Predefined device/exchange lists** with automatic filling of the official URLs.
- **Automatic quick-overview table** built from all entries.
- **Two visual overviews** at the end of the wizard: a connected full diagram with a distinct color for each seed and its derived paths, plus individual seed/wallet diagram cards with local wallet and service icons. Both print on fixed A4 landscape sheets with 15 mm internal margins; diagram cards are grouped on pages without cutting a card, while the full diagram offsets parallel connections and leaves clear bands at page breaks. Neither view asks for or displays seed words, PINs, passphrases, or storage locations.
- **Print-optimized PDF layout**: a running header (colored ClavaStack logo + URL) and footer
  (branding + page number) on every page, even margins on all four sides, no
  cut-off/overlapping content from page 2 onward (thead/tfoot spacer technique).

## Compact PDF

The compact plan groups BIP85 wallets around their source seed. Each arrow shows the
index and word count. The app icon, device number and a line for notes identify each
wallet. A wallet without a confirmed source stays in a separate list. Codes such as
S1 (seed), B1 (backup within that seed) and H1 (hardware device) link the records.

The layout omits the glossary and introductory pages. It measures the selected records
after fonts and images load, keeps diagrams intact, repeats section headings as needed
and uses spare space for notes. It prints on A4 portrait sheets in English or German.
The app includes a short yearly check when a reminder or custom items are configured.
Offline-only details such as xpubs and descriptors follow the same setting as the detailed plan.

## What the PDF looks like

The plan identifies seeds by name and links them to devices and backups. Keep the seed words
out of the app and the printed plan. After printing, add storage locations by hand.

![Sample page of the generated PDF – general info and trusted contacts](assets/screenshot-pdf-1.png)
![Sample page of the generated PDF – hardware device section](assets/screenshot-pdf-2.png)

## Project layout

| File | Purpose |
|------|---------|
| `index.html` | Wizard and standard PDF plan (HTML, CSS, vanilla JS) |
| `assets/compact-plan.js` / `assets/compact-plan.css` | Compact PDF layout, BIP85 diagrams and pagination |
| `diagram.js` / `diagram.css` | Automatically generated diagram views and print styles |
| `assets/diagram/` | Local backup, smartcard and seed illustrations used by the diagrams |
| `assets/bitcoin-icons/` | Local generic diagram icons from Bitcoin Design |
| `app/` | Mobile app (Android and iOS), kept apart from the website: see [app/README.md](app/README.md) |
| `sw.js` / `site.webmanifest` | Service worker + PWA manifest for offline mode ("Make available offline") |
| `fonts/` | Self-hosted Roboto (latin + latin-ext), shared by the website and the app |
| `assets/clavastack-logo.png` | ClavaStack logo (source) |
| `.github/workflows/sync-to-clavastack.yml` | CI: mirrors the planner files to the ClavaStack website on every push |
| `.gitignore` | OS/editor artifacts |

No external dependencies. Roboto is bundled locally under `fonts/`; no Google Fonts request is made.

## Live version

The current `index.html` runs live at **[clavastack.com/inheritance-planner](https://clavastack.com/inheritance-planner)**
(auto-synced on every push, see the CI workflow above).

## Mobile app (Android and iOS)

**Android** · [Download the signed APK](https://bitcoininheritance.app/#download) · [Install from Zapstore](https://zapstore.dev/apps/com.clavastack.inheritanceplanner) · [GitHub releases and checksums](https://github.com/Schnuartz/bitcoin-inheritance-planner/releases/latest)

The Android release requires Android 7.0 or later. Compare the APK SHA-256 with the checksum on its GitHub release. The signing certificate SHA-256 is `cfe1eb4494099a4bea164858e24e06c5485aa6c3dbeae2a62266cc87397bb0f0`.

The planner also ships as a mobile app, **Bitcoin Inheritance Planner**, built with [Capacitor](https://capacitorjs.com). It lives in [`app/`](app/README.md) and is built from the same core files as this website plus app-only features (password lock, plans list, calendar, yearly check, backup to a password manager). The website does not contain those features. GitHub Actions builds the app automatically when `app/` or the shared core files change.

## Security notice

A completed plan may contain highly sensitive information such as storage locations and PINs. Only fill it out on a trusted device, save/print it offline, and store printouts securely.

## License

The [OpenDime photograph](https://commons.wikimedia.org/wiki/File:Coinkite_Opendime_(42880206301).png) by Gareth Halfacree is licensed under [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). The bundled WebP is a resized copy under the same license.

Licensed under the [Common Public Attribution License 1.0 (CPAL-1.0)](LICENSE). Unlike a
plain MIT/Apache license, CPAL contractually requires visible attribution: if you embed,
redistribute, or build on this tool — including on your own website — [Exhibit B of the
LICENSE](LICENSE) requires the single word **"ClavaStack"**, prominently and legibly
displayed in the user interface, as an active hyperlink to https://clavastack.com. No logo
or additional wording is required — but it must be there, not buried in a source file or
credits page.

Generic diagram symbols use selected [Bitcoin Icons](https://github.com/BitcoinDesign/Bitcoin-Icons)
under the MIT license; the required notice is in
[`assets/bitcoin-icons/LICENSE-MIT`](assets/bitcoin-icons/LICENSE-MIT). Wallet and service
logos continue to use the planner's existing local images.
