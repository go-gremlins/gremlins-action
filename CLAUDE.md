This file provides guidance to Claude Code (claude.ai/code) when
working with code in this repository.

## Project Overview

The official GitHub Action for [Gremlins](https://github.com/go-gremlins/gremlins),
a mutation testing tool for Go. It resolves a Gremlins release (`latest`, a
fixed version or a semver range), downloads and caches the binary for the
runner's OS and arch, and runs `gremlins unleash` with the user's `args` in
`workdir`. Users reference it as `go-gremlins/gremlins-action@v2`.

## Commands

```bash
npm ci                # install
npm test              # vitest with coverage
npm run lint          # oxlint (type-aware)
npm run format        # oxfmt
npm run package       # bundle src/ into dist/ with Rolldown
npm run all           # typecheck + format + lint + package + test
```

## Layout

```text
action.yaml   - inputs and runtime (node24, dist/index.js)
rolldown.config.ts - bundles src/ into dist/
build/        - Rolldown plugin that writes dist/licenses.txt
src/
  index.ts    - entry point; turns on source maps, then loads main
  main.ts     - wires the pieces and reports failure
  context.ts  - inputs, platform and arch mapped to Gremlins' archive names
  version.ts  - release lookup on github.com, no API (latest, exact, semver range)
  artifact.ts - download, extract and tool-cache the binary
  signature.ts - verify the Sigstore signature of checksums.txt
  gremlins.ts - runs `gremlins unleash`
__tests__/    - unit tests (vitest, ts-mockito)
test/         - Go module the integration workflow runs the action on
docs/         - design specs and plans
```

## Rules

- **Commit `dist/`.** The action runs the bundle, not `src/`. Run
  `npm run package` and commit `dist/` with every source change;
  `check-dist.yml` fails otherwise.
- Conventional commits (`fix:`, `feat:`, `docs:`, `build(deps):`, ...),
  referencing the issue (`(#54)`).
- TDD: write the failing test in `__tests__/` first.
- Workflows pin actions by commit SHA with the version in a comment, use
  `permissions` at least privilege and `persist-credentials: false`; zizmor
  audits them.
- Behavior that depends on a Gremlins feature must check the resolved
  Gremlins version, since users can pin old releases.
- Issues use What / Why / Notes sections, a type label, a `size/*` label
  and a `priority: *` label, and belong to a milestone.

## User-facing documentation

Users read about the action in two places: this repo's `README.md` and
the Gremlins site, https://gremlins.dev/latest/usage/ci/github-action/,
whose source is `docs/docs/usage/ci/github-action.md` in
go-gremlins/gremlins.

If a change deserves to be documented for users (a new or changed input or
output, new behavior, a new minimum Gremlins version, a changed default,
a new example), you must:

1. Update `README.md` in the same change.
2. Open a pull request against go-gremlins/gremlins updating
   `docs/docs/usage/ci/github-action.md` (and any other page it affects),
   and link it from this repo's pull request.

Internal changes (refactors, tests, CI, dependency bumps) need neither.
