# Document PR diff runs, --fail-on and exit codes (#70)

## Intent

Users of the action can't find how to mutation-test only a pull request's
changes, how to fail on mutants the tests never judged (`--fail-on`), or what
a failing exit code means. The gremlins.dev page is also stale: its example
uses `@v1` and is not a valid workflow (no `runs-on`/`steps`).

## Goals / non-goals

- Goal: README and gremlins.dev both show a PR `--diff` workflow, `--fail-on`
  next to the thresholds, and a link to the exit code reference.
- Goal: gremlins.dev page matches the README (valid workflow, `@v2`, `token`
  input, SHA pinning, checksum note from go-gremlins/gremlins#474).
- Non-goal: copying the exit code table; link it so a new Gremlins code needs
  no docs change here.
- Non-goal: changing the action's behavior (#69 covers the failure message).

## Approaches

- **Link the exit code reference (picked):** one source of truth, survives
  new codes (code 21 is already on Gremlins `main`, unreleased).
- Copy the table into the README: drifts with every Gremlins release.

## Design

README (this repo):

- New "Pull requests" section: a `pull_request` workflow with
  `actions/checkout@v7` and `fetch-depth: 0`, and
  `args: --diff "origin/${{ github.base_ref }}"`.
- "Failing the build": add `--fail-on` (needs Gremlins v0.8.0+), link
  https://gremlins.dev/latest/usage/commands/unleash/#exit-codes, and note
  that `version: latest` can pick up new failure codes (19 and 20 arrived in
  v0.8.0); pin a version or range for stable behavior.

go-gremlins/gremlins (one PR, linked from this repo's PR):

- `docs/docs/usage/ci/github-action.md`: rewritten from the README: valid
  workflow on `@v2` with current `checkout`/`setup-go`, the `token` input,
  "Te version" typo gone, SHA pinning, the PR and failing-the-build sections.
  Keeps the checksum sentence from #474.
- `docs/docs/usage/commands/unleash/index.md`: `actions/checkout@v4` →
  `@v7` in the `--diff` section.

No code, no `dist/` change.
