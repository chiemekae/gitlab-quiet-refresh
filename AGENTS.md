# AGENTS.md

Notes for an AI agent changing gitlab-quiet-refresh. [README.md](README.md) says
what it does. This file says how the code is laid out and the rules it holds to.

## Layout

| Path | Holds |
|---|---|
| `src/core/page.ts` | Which GitLab page a URL is, and the key two tabs on the same page share. |
| `src/core/gitlab.ts` | The GitLab client: REST and GraphQL, both over GET, with the session cookie. |
| `src/core/fingerprint.ts` | What each page type compares, read from the API. |
| `src/core/changes.ts`, `tracker.ts` | Change detection: what the page showed, what GitLab says now, when it last moved. |
| `src/core/policy.ts` | When a change is due a refresh: urgent or settled, the gap, arrival, backoff. |
| `src/core/timing.ts` | Every delay in one place. The README quotes them: keep both in step. |
| `src/core/refresh-note.ts` | What a page leaves for the one that replaces it. |
| `src/core/dom/hold.ts` | The one place that says whether a refresh would cost the user something. |
| `src/core/dom/` | What `hold.ts` is built on (`fields`, `edits`, `activity`, `visible`), scroll save and restore, error alerts. |
| `src/extension/content/` | The page's loop: ask, compare, check for a hold, refresh. |
| `src/extension/background/` | The answers: `read.ts` for one request, `source.ts` for reads shared between tabs, `sites.ts` for the script registration, `start.ts` for the wiring to `browser`. |
| `src/extension/popup/` | Turning a site on or off. |
| `src/entrypoints/` | WXT entrypoints, thin calls into `src/extension/`. WXT reads every file here as an entrypoint: their tests live in `src/extension/entrypoints.test.ts`. |
| `test/` | Test helpers: a fake window, fake extension APIs. |

## Rules to hold

- **A page only refreshes itself.** `location.reload()` in `content.ts` is the
  only refresh in the extension. Never add `tabs.reload` or `tabs.update`: the
  background cannot see drafts, and a tab number outlives the page it showed.
- **One way to a refresh.** Every refresh, errors and arrival included, follows
  an answer from GitLab, and checks `holdReason()` after it with no `await` in
  between.
- **The first read is the page.** What GitLab says as the page loads is what
  later answers are compared with, so it waits for nothing, a hidden tab
  included. Every later read needs a visible page.
- **When in doubt, hold.** A refresh that comes late costs little. A lost
  comment does not come back. A pause in typing or a lost focus is never
  permission.
- **An answer belongs to the resource it was asked for.** A `Watch` is replaced
  when the page moves to another resource, and answers for the old one are
  dropped.
- **Nothing on the page.** No banner, button or badge. The console says why a
  refresh waits, without URLs or page text.
- **Read-only against GitLab.** GET only, GraphQL included, and no redirects.
  Nothing goes anywhere else.
- **An unknown value is never a change.** A failed side request or a transient
  merge status reads as `undefined`, and is absorbed.
- **Per-site opt-in.** No host permission until the user turns a site on, and
  the background checks it before and after each read.

## What GitLab does that you would not guess

Checked on GitLab 19.7. Look again when a hold misbehaves.

- Every merge request holds hidden textareas full of text
  (`.js-task-list-field`). Text in a hidden field is not a draft. `edits.ts`
  follows what the user changed instead.
- The default comment box is a rich text editor. Empty, it still contains a
  space. A draft can be an image with no text.
- Submitting a comment empties the box at once, while the request is out. The
  text comes back if it fails. Meanwhile the comment shows as `.being-posted`.
- In file-by-file view, switching files takes an open inline editor down. GitLab
  deletes its autosaved copy, keeps the text in memory, and restores it when you
  return to the file. Submitting locks the editor before it goes, and discarding
  goes through a dialog. `edits.ts` tells them apart that way.
- A draft keeps its file (`diff-file[id]`) for life, but not its thread id:
  changing the lines it covers gives it a new one. Text alone never tells two
  drafts apart.
- A rich text editor empties itself as it is removed.
- After a submit from the keyboard, the empty box keeps the focus.
- "Viewed" and task list checkboxes save on the spot. The ones in the merge box
  do not.

## Testing

- Vitest on jsdom, 100% coverage, enforced by `vitest.config.ts` and CI.
- Logic takes its world as arguments: a window, a `read` function, a `fetch`.
  Tests pass fakes from `test/` rather than mocking modules. `vi.mock` is kept
  for the entrypoints.
- Timers are faked (`vi.useFakeTimers`). Drive them with
  `vi.advanceTimersByTimeAsync`.
- jsdom lays nothing out: `test/dom.ts` gives an element a size, and
  `vitest.setup.ts` supplies `checkVisibility`.
- Name tests after what the user sees.

## Conventions

- Strict TypeScript with `noUncheckedIndexedAccess`, ESLint `strictTypeChecked`
  and `stylisticTypeChecked`, Prettier.
- Comments say why, in the present tense, in a line or three. No history, no
  restating the code, no task markers.
- Conventional Commits.
- TypeScript stays on 6.0: typescript-eslint caps its peer range below 6.1.
