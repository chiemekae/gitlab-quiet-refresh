# Contributing

Bug reports and pull requests are welcome. [AGENTS.md](AGENTS.md) describes the
layout and the rules the code holds to. Read it before a change of any size.

## Set up

You need Node 22.18 or later. `.nvmrc` pins the version CI uses.

```bash
git clone https://github.com/chiemekae/gitlab-quiet-refresh
cd gitlab-quiet-refresh
npm ci
```

## Check a change

```bash
npm test             # vitest on jsdom, with coverage
npm run lint
npm run typecheck
npm run format:check
npm run build        # Chrome and Firefox
```

CI runs the same steps, and fails under 100% coverage. A pre-commit hook runs
ESLint and Prettier on the staged files.

jsdom is not GitLab. After a change to `src/core/dom/`, load
`.output/chrome-mv3` unpacked and try it on a real merge request: type a draft,
submit it, collapse it.

## Pull requests

- One change per pull request, with tests for the behaviour it adds or fixes.
- Name tests after what the user sees: `refreshes the moment you come back to a
  stale page`, not `sets arrivedAt on focus`.
- Title commits and pull requests with Conventional Commits: `feat:`, `fix:`,
  `refactor:`, `docs:`, `chore:`.
- Note user-facing changes under `Unreleased` in [CHANGELOG.md](CHANGELOG.md).

## Taking changes from the original

The fork does not merge the original automatically. Read each of its releases,
and port what applies. GitLab API changes in `src/core/fingerprint.ts` and
`src/core/page.ts` are the likely ones.

## Releasing

1. Set the version in `package.json`, and move the `Unreleased` entries of
   CHANGELOG.md under a heading for it.
2. Once CI passes on that commit, tag it `v<version>` and push the tag. The
   release workflow builds the zips from a clean install and publishes them.
