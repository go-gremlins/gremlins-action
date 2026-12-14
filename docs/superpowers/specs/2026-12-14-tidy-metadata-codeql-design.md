# Tidy package.json metadata and the CodeQL workflow (#72)

## Why

`package.json` is stale and the CodeQL workflow is the untouched GitHub
template. This prepares v2.1.0, which ships once Gremlins 0.9.0 is out and
the open action PRs are merged. Internal change: no README or gremlins.dev
update.

## Approaches

Only one sensible way: edit the two files in place. Nothing runtime is
touched, so there is no design choice to make.

The version was the one open question: `2.0.1` (matches the latest tag)
or `2.1.0` (matches the release this milestone produces). Decided:
`2.1.0`, set ahead of the release.

## Changes

- `package.json`: `version` to `2.1.0`; `keywords` from
  `actions, node, setup` to `actions, node, gremlins, mutation-testing, go`.
- `package-lock.json`: regenerate the version fields with
  `npm install --package-lock-only`.
- `.github/workflows/codeql-analysis.yml`: drop the header comment block,
  the template comments and the Autobuild step (a no-op for JavaScript).
  Triggers, schedule, permissions, SHA pins and
  `persist-credentials: false` stay; the single-language matrix stays to
  keep the diff small.

## Non-goals

No change to `src/`, `dist/`, tests or user docs.

## Verification

`npm run all` passes; the workflow still parses (zizmor if available).
