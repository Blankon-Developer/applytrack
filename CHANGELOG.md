# Changelog

This file records user-facing changes to Onward (formerly ApplyTrack Local). Ready-to-install ZIP packages are available on [GitHub Releases](https://github.com/Blankon-Developer/applytrack/releases).

## [2.0.0](https://github.com/Blankon-Developer/applytrack/releases/tag/v2.0.0)

### Changed

- The app is now named Onward. The extension name, release ZIP (`onward-<version>.zip`), backup file names, and internal storage identifiers use the new name.
- New Onward icon and logo for the toolbar, extension pages, popup, and capture panel. The full icon kit is in `branding/`.

### Security

- Your password, recovery code, and backup passphrase now protect your data with Argon2id, which uses 64 MiB of memory per attempt. This makes guessing a password from a copied vault or backup file much more expensive than the previous PBKDF2 setting.
- Encrypted keys now authenticate their format version and key derivation settings.
- After five wrong passwords or recovery codes in a row, ApplyTrack waits before accepting another attempt, starting at 2 seconds and doubling up to 5 minutes.

### Breaking

- Vaults and encrypted backups created by earlier versions cannot be opened. Choose **Forgot password? → Start over with an empty vault**, then set up ApplyTrack again.

## [1.3.5.3](https://github.com/Az-Rof/applytrack-extension/releases/tag/v1.3.5.3)

### Fixed

- Indeed sync now shows the **Closed** label when My Jobs reports that the job listing has expired.
- Kalibrr sync now shows the **Closed** label after a job's application deadline has passed, even if the listing is still marked active.

Run **Sync Indeed** or **Sync Kalibrr** after upgrading to refresh the **Closed** labels on existing entries. The label describes the listing and is separate from the application status.

## [1.3.5.2](https://github.com/Az-Rof/applytrack-extension/releases/tag/v1.3.5.2)

### Fixed

- The **Others** platform filter includes custom platforms such as Gmail alongside entries labeled **Others**.

### Documentation

- Added screenshots for the popup, Capture side panel, Applications, and Local settings.
- Documented how to grant job board access, enable Auto-capture, and use manual Sync.

## [1.3.5.1](https://github.com/Az-Rof/applytrack-extension/releases/tag/v1.3.5.1)

### Fixed

- Kalibrr sync now maps **Rejected Candidates** to **Rejected**, including applications shown under **Inactive**. A closed job listing is tracked separately from an application rejection.
- Run **Sync Kalibrr** after upgrading to refresh existing application statuses.

## [1.3.5](https://github.com/Az-Rof/applytrack-extension/releases/tag/v1.3.5)

### Added

- **Capture this job** opens an editable draft in Chrome's side panel on the current job tab.
- The Applications table can sort by **Progress**, and the expanded view has a **Columns** menu for employment type, salary, company location, and source.
- The sidebar has a Trakteer support link.

### Changed

- Application search includes the job location alongside the title and company name. Company location is displayed separately.
- Local vault passwords require at least eight characters. Password fields include a show or hide button.

### Fixed

- Glints auto-capture handles confirmations from **For You** even when the selected recommendation changes. Glints employment type `CONTRACTOR` displays as **Contract**.
- JobStreet Indonesia auto-capture can follow applications into a new tab and fill job details when available.

## 1.3.4

### Added

- Excel import and export in **Local settings**, including an import preview.

### Fixed

- Improved job location, employment type, and salary capture across supported job boards where the data is available.
- Improved automatic capture and history sync across supported job boards.
