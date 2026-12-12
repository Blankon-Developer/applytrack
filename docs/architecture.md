# Architecture

ApplyTrack Local is a Manifest V3 Chrome extension with no server. Everything runs in four places inside Chrome, and they talk to each other only through `chrome.runtime` messages.

```text
 ApplyTrack pages                      Service worker                      Job board tabs
 (dashboard, popup,   vault-request    (src/background/)    APPLYTRACK_*   (content scripts,
  vault, capture  ───────────────────▶  worker.ts  ◀────────────────────── src/job-boards/content/)
  panel; src/ui/)  ◀─── reply ───────   │                  ── reply ──▶
                                        │ serialize()
                                        ▼
                                  Encrypted vault (src/vault/)
                                  IndexedDB + chrome.storage.session
```

## Where things live

| Folder | What it holds |
| --- | --- |
| `src/background/` | The service worker. `worker.ts` only registers Chrome listeners and routes messages; each other module owns one concern. |
| `src/vault/` | Encryption (`crypto.ts`, `kdf.ts`), the IndexedDB record (`storage.ts`), unlock throttling and backup files. Has no Chrome UI code. |
| `src/applications/` | The data model: types, status names, validation and the rules for saving, importing and merging applications (`model.ts`). |
| `src/job-boards/` | Everything about job boards: the registry (`boards/`), history readers (`history/`), response parsers (`parsers/`), page scripts (`content/`) and the rules that merge board rows into the vault (`platform-sync.ts`). |
| `src/reminders/`, `src/analytics/` | Follow-up reminder rules and the metrics and rule-based insights shown in the dashboard. |
| `src/ui/` | The extension pages. `dashboard.tsx` is a React app with its pages in `pages/` and components in `components/`; `popup.ts`, `capture-panel.ts` and `interface.ts` (the vault page) are plain DOM. `data.ts` is the only way the dashboard reaches the vault. |

`scripts/build.mjs` bundles the worker, each page and each content script with esbuild into `dist/`, and checks that the manifest's host permissions match the board registry.

## Message flow

### From ApplyTrack pages

Pages send `{ type: "vault-request", action, input }` (see `request()` in `src/ui/data.ts`). The worker accepts these only from its own pages (`isTrustedPage` in `worker.ts`) and hands them to `background/vault-actions.ts`, which looks the action up in tables grouped by what it needs:

- `withoutVault`: nothing (`status`, `setup`, …),
- `withVault`: a vault that is set up (`unlock`, `recover`),
- `unlockedReads`: the unlocked data, read only (`read`, …),
- `dataChanges`: the unlocked data, changed (`save-application`, `settings`, …). These return whether to save, and the dispatcher encrypts and writes once.

Every vault action runs through `serialize()` in `vault-session.ts`, a queue that runs one operation at a time, so two messages never read and write the same revision. After a write the worker broadcasts the change so open pages refresh.

`sync-board` and `register-boards` run outside that queue because they wait on the network or on Chrome permissions (`background/board-sync.ts`).

### From job board pages

Content scripts send `APPLYTRACK_*` messages (a capture, a submitted application, a status update, an apply-flow step). Before anything else the worker checks the sender:

1. It is this extension's content script, in a tab, in the top frame, on a supported board.
2. `background/message-rules.ts` allows this message type from this page. This table is the boundary between web pages and the vault: any type or page missing from it is ignored.

`background/page-messages.ts` then handles each type in three steps: network lookups outside the queue (for example Glints job details), the vault update inside the queue, and lookups for fields the page could not read.

Functions passed to `chrome.scripting.executeScript` (`readJobPage`, `readGlintsCaptureDetails`, the history readers) run inside the job board page, not in the worker. They must not use anything from their module's scope; `tests/test-injected-functions.mjs` runs each one in an isolated context to keep it that way.

## The vault

All application data is one JSON document (`VaultData` in `src/applications/types.ts`), encrypted with AES-GCM under a random data key. The data key is stored twice, wrapped with a key derived (Argon2id, `kdf.ts`) from the password and from the recovery code. IndexedDB holds the single encrypted record.

Unlocking puts the data key in `chrome.storage.session`, which Chrome keeps in memory only. Locking (manually, on the inactivity alarm, or when Chrome closes) removes it with everything else tied to the session. Wrong passwords are throttled (`vault/throttle.ts`).

## Job boards

Each board is one entry in `src/job-boards/boards/` (name, host permissions, how to find the posting id in a URL, content scripts) plus a history reader in `src/job-boards/history/` registered in `history/index.ts`. The UI, the worker and the build read the list from there. [Adding a job board](adding-a-job-board.md) walks through the steps.

Rows read from a board go through `applyPlatformRows` in `platform-sync.ts`, which decides for each row whether to create an application, update it, or leave it. A status the user chose by hand is never overwritten, and a board can only move an application forward from what the extension itself sets.

## Tests

| Command | Covers |
| --- | --- |
| `npm test` | Unit tests in `tests/test-*.mjs`, run by Node directly on the TypeScript sources: worker messages (with in-memory fakes for IndexedDB and Chrome APIs in `tests/support/`), the vault, parsers, sync rules and injected functions |
| `npm run test:chromium` | The built extension in Chromium: setup, editing, backups, recovery and, with `--platform-fixtures`, each board against simulated pages |

CI (`.github/workflows/ci.yml`) runs formatting, lint, type checks, unit tests, the build and the Chromium suite on pull requests and on pushes to `main`.
