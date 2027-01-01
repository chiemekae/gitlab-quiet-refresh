# Changelog

User-facing changes, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.2] - 2026-12-31

### Fixed

- An unsent inline comment keeps holding a refresh when you write the same text
  in a comment on another file, even for a moment, and then clear that one.

## [0.2.1] - 2026-12-31

### Fixed

- An unsent inline comment holds a refresh after you switch to another file in
  file-by-file view. GitLab keeps it in memory only, and a refresh lost it.
- A tab opened in the background refreshes on your first visit when something
  changed before it. It went unnoticed until the next change.

## [0.2.0] - 2026-12-31

The first release of the fork. It starts from
[GitLab Live Refresh 0.1.0](https://github.com/TomyCesaille/gitlab-live-refresh/releases/tag/v0.1.0),
plus documentation changes made after it.

### Fixed

- A page with a draft no longer reloads after a couple of minutes.
- A tab that moved on from GitLab to another website is never reloaded.
- A collapsed draft, or one that is only an image, holds a refresh.
- A comment GitLab is still saving is not cut off, also when you come back to
  the tab.
- After an update, or after being disabled and enabled, the extension runs again
  without a browser restart.
- Moving the mouse as a page refreshes no longer costs you the scroll position.

### Changed

- Background tabs stay as they are until you return to them.
- Refreshes wait silently. The banner is gone.
- Turning a site off leaves its pages as they are.
- A "Something went wrong" is retried only on a page you have not used yet.
- A rate limit from GitLab is respected, and redirects are refused.
- It runs only on merge request, pipeline and job pages, and no longer asks for
  the `storage` and `alarms` permissions.

### Removed

- The userscript, the debug trace in local storage, the website and the store
  releases.
