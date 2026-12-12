# Adding a job board

Every job board is described in two places under `src/job-boards/`:

- `boards/<board>.ts` is the **definition**. The UI, the service worker and the content scripts all share it, so it holds only data and small pure functions.
- `history/<board>.ts` is the **history reader**. Only the service worker uses it to read the board's application history and turn it into rows.

Code that runs on the board's pages lives in `content/`. The build bundles each script there into `adapters/<name>.js`.

## Checklist

1. **Definition**: create `src/job-boards/boards/<board>.ts`:

   ```ts
   import { contentScript, type JobBoard } from "./job-board.ts";

   const origins = ["https://*.example.com/*"];

   export const example = {
     name: "Example", // shown in the UI and stored on applications
     origins, // host permissions the user grants
     postingId: (url: URL) => url.pathname.match(/\/jobs\/(\d+)/)?.[1] ?? "", // url is on one of the origins
     contentScripts: [contentScript("example", origins, ["adapters/content.js"], "ISOLATED", "document_idle")],
   } satisfies JobBoard;
   ```

   Add it to `jobBoards` in `boards/index.ts`. The job board settings list boards in this order.

2. **Manifest**: add the same origins, in the same order, to `optional_host_permissions` in `src/manifest.json`. `npm run build` fails when they differ.

3. **History**: create `src/job-boards/history/<board>.ts` with:
   - `read<Board>History(tab, context)`, which reads the history from a signed-in tab and throws an error the user can act on (for example "Sign in to Example and try again.").
   - `<board>Rows(payload)`, which turns what was read into rows for `applyPlatformRows`: `jobTitle`, `companyName`, `jobUrl`, `status` and, when known, `appliedAt`, `location`, `salary`, `employmentType` and `externalId`.

   Register both in `boardHistories` in `history/index.ts`. In `STATUS_MAPS` in `parsers/platform.ts`, map the board's own status names to ApplyTrack statuses. Use `{}` if the board needs no mapping.

   Functions passed to `chrome.scripting.executeScript` (directly or through `scriptResult`) are serialized. They must not use anything outside their own body. `tests/test-injected-functions.mjs` checks this.

4. **UI**: `npm run typecheck` reports every place still missing the new board: `STATUS_MAPS`, `PLATFORMS` in `src/applications/status.ts` (the platform choices in forms and filters) and `PLATFORM_GUIDES` in `src/ui/pages/sync/page.tsx`.

5. **Capture** (optional): to record applications as they are submitted, have a content script send `APPLYTRACK_CAPTURE` (or a board-specific message). Add an acceptance rule for any new message type to `src/background/message-rules.ts`, and a handler to `src/background/page-messages.ts`. Functions shared between content scripts through `globalThis` are declared in `src/job-boards/content-globals.d.ts`.

6. **Tests**: add conversion cases to `tests/test-local-platforms.mjs`, and message acceptance cases to `tests/test-worker-messages.mjs` if the board sends new messages. Then run `npm test`, `npm run build` and the Chromium suite.
