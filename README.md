<img src="src/assets/icon.svg" alt="" width="64" height="64">

# Quiet Refresh for GitLab

GitLab pages go stale. A pipeline still reads `running` long after it passed,
or a merge request misses the comment that just landed. This browser extension
notices, and refreshes the page for you, silently and never over your work.

It is a fork of
[GitLab Live Refresh](https://github.com/TomyCesaille/gitlab-live-refresh) by
Joris La Cancellera, with a different answer to one question: who may refresh a
page. See [What differs from the original](#what-differs-from-the-original).

## What it does

It watches merge requests, pipelines, pipeline lists and jobs, on gitlab.com or
a self-managed GitLab.

| Situation | What happens |
|---|---|
| The page is on screen, and you have been idle for 8 seconds | It refreshes when something changed, and puts you back where you were scrolled |
| You are scrolling, clicking or typing | It waits |
| You have a draft, on screen or not, or an unsaved choice | It waits until you submit or discard it, however long that takes |
| GitLab is still saving your comment | It waits, so the save is not cut off |
| Text is selected, or a dialog or menu is open | It waits |
| The tab is in the background | Nothing happens. A tab you open in the background is checked once as it loads, so that your first visit can tell what changed. |
| You come back to the tab | It checks at once, and refreshes if the page is stale and safe |
| GitLab is down, limits requests, or signed you out | The page stays as it is, and checks slow down |

It adds nothing to the page: no banner, no button, no badge.

## Install it from a file

There is no store version.

### Chrome, Edge and other Chromium browsers

1. Download `gitlab-quiet-refresh-<version>-chrome.zip` from the
   [releases](https://github.com/chiemekae/gitlab-quiet-refresh/releases), or
   [build it](#build-it).
2. Unzip it into a folder you will keep. The browser runs it from there.
3. Open `chrome://extensions` and turn on **Developer mode**.
4. Click **Load unpacked** and pick the folder that holds `manifest.json`.
5. Open a GitLab page, click the extension's icon, then **Turn on**. The browser
   asks for access to that one site.

To update, replace the files in the same folder, then click the reload arrow on
the extension's card in `chrome://extensions`. It never updates itself.

A company can block unpacked extensions. If **Load unpacked** is missing or
fails with a policy message, ask your IT team.

### Firefox

Firefox only keeps extensions that Mozilla signed. You can try this one until
the next restart: open `about:debugging#/runtime/this-firefox`, choose **Load
Temporary Add-on**, and pick the Firefox zip.

## Turn it off

Click the icon, then **Turn off**. Open pages stop checking within 15 seconds or
so. They are not reloaded.

## Privacy and permissions

It collects nothing and has no server. It sends read-only requests to the GitLab
sites you turned on, with your own session, and refuses redirects to anywhere
else.

| Permission | Why |
|---|---|
| Access to a site | Asked for when you turn that site on, never at install. The browser grants the whole host. The extension runs only on the four kinds of page above. |
| `activeTab` | To see which site you are on when you click the icon |
| `scripting` | To run on the sites you turned on |

It stores one thing, in the tab's session storage, right before it refreshes a
page: which merge request, pipeline or job it was, the time, the scroll position
and an error count. The refreshed page deletes it as it loads.

## What it cannot do

- It compares GitLab with what GitLab said when the page loaded. A page that was
  already wrong at that moment is only corrected at the next change. The same
  goes for pages that were open before you turned the site on or updated the
  extension: reload those once yourself.
- It cannot correct GitLab's API when that is stale too.
- A pipeline page follows its first 100 jobs and its first 100 downstream
  pipelines. The pipeline list follows the first 20.
- It recognises drafts from how GitLab builds its pages today. When it cannot
  tell, it waits.

## See why it waits

Open the browser console on the page and show the **Verbose** level. Each line
starts with `[gitlab-quiet-refresh]` and gives a reason, such as
`waiting: draft` or `refresh: pipeline`. The lines carry no URL and no text from
the page.

## What differs from the original

The [original](https://github.com/TomyCesaille/gitlab-live-refresh/tree/v0.1.0)
refreshes background tabs from its background worker, by tab number. The worker
cannot see the page, so in version 0.1.0 it could reload a tab where you were
drafting, or one that had moved on to another website.

Here, a page can only refresh itself. The worker answers one question, "what
does GitLab say now?", and knows nothing about tabs. The fork also:

- protects drafts you cannot see right now, drafts that are only an image, and
  comments that GitLab is still saving
- waits silently instead of showing a banner
- leaves background tabs alone until you return
- runs only on the pages it watches, and drops the `storage` and `alarms`
  permissions
- does not retry a "Something went wrong" that may be about something you just
  did
- has no userscript, website or store release

## How it works

```
 page on screen                              background worker        GitLab API
 ──────────────                              ─────────────────        ──────────
 loads ───────── what does it look like? ──▶ site turned on? ───────▶ GET, as you
 idle, every 15 s ─ and now? ──────────────▶ site turned on? ───────▶ GET, as you
              ◀──────────────────────────── the values
 changed, and still nothing of yours in the way?
   yes ─▶ the page refreshes itself
   no  ─▶ it waits, then asks again
```

| Page | What it compares |
|---|---|
| Merge request | State, head commit, comment count, head pipeline and its status, merge status, approvals, last update |
| Pipeline | Status, and each job and downstream pipeline with its status |
| Pipeline list | The first 20 pipelines under the page's filters, with each stage's status |
| Job | Status |

Refreshes are at least 45 seconds apart, except when you come back to a tab. A
change that is only an edit, such as a bot rewriting its comment, waits until
the page has been still for 30 seconds.

## Build it

You need Node 22.18 or later.

```bash
npm ci
npm run build   # .output/chrome-mv3 and .output/firefox-mv3
npm run zip     # the same, as zip files
```

See [CONTRIBUTING.md](CONTRIBUTING.md) to change it.

## License

[MIT](LICENSE). Not affiliated with GitLab Inc.
