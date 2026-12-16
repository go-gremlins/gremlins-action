# Cache the test map between runs (#57)

## Intent

`--test-selection` builds a map of which tests execute which lines. A warm
map makes a run much cheaper, but every CI runner starts cold, so CI pays the
full mapping cost on every run. An opt-in `cache` input keeps the map between
runs with `@actions/cache`.

## Goals / non-goals

- Goal: with `cache: true`, restore the test map before `gremlins unleash`
  and save it afterwards, even when the run fails its thresholds.
- Non-goal: the verdict cache (`--cache-dir`); it stays with the user.
- Non-goal: turning the cache on by default; revisit if `--test-selection`
  becomes Gremlins' default.
- Anti-goal: a cache problem failing the step, or hiding Gremlins' own error.

## Decisions (from the issue)

- **Where.** Set `GREMLINS_CACHE_DIR` to `$RUNNER_TEMP/gremlins-cache` and
  cache that directory; if the workflow already sets `GREMLINS_CACHE_DIR`,
  cache that path instead.
- **Gremlins before 0.9.0** ignores `GREMLINS_CACHE_DIR`: skip the cache and
  log a warning.
- **Key.** Restore by prefix `gremlins-testmap-<os>-<arch>-<hash of go.sum>-`;
  save under that prefix plus `<GITHUB_RUN_ID>-<GITHUB_RUN_ATTEMPT>`. `go.sum`
  is read from the `workdir` module; a module without one hashes to a fixed
  value. Stale map entries are misses, never wrong answers.
- **Base branch.** PRs restore caches saved on their base branch, so runs on
  `main` warm the cache for every PR (GitHub's cache scoping; nothing to do).
- **Failed runs.** Save in a `finally`; the action has no post step.
- **Growth.** Every run saves a new entry until GitHub evicts old ones
  (10 GB per repository). The README says so.

## Approaches

- **New `src/cache.ts` with a `TestMapCache` class (picked):** `restore()`
  and `save()`, wired in `main.ts` around `gremlins.run()`. Keeps caching out
  of the class that builds and runs the command.
- Inline in `Gremlins.run()`: fewer files, but mixes caching into command
  execution and makes its tests carry cache mocks.

## Design

- `action.yaml`: input `cache`, default `false`.
- `Context.getInputs()` reads it with `core.getBooleanInput`.
- `TestMapCache(ctx, version)`:
  - `restore()`: no-op unless `cache` is on; warn and disable when the
    resolved Gremlins version is below 0.9.0 or the cache service is
    unavailable; otherwise set `process.env.GREMLINS_CACHE_DIR` (only for
    this step: `exec` inherits `process.env`) and restore by prefix.
  - `save()`: no-op when disabled; skip with an info line when the directory
    is missing or empty (e.g. `cache: true` without `--test-selection`);
    otherwise save under the full key.
  - Neither method throws: cache errors become warnings.
- `main.ts`: `await cache.restore()`, then `try { await gremlins.run() }
  finally { await cache.save() }`.
- Hash `go.sum` with Node's `crypto` (sha256).
- Tests first in `__tests__/cache.test.ts` (version gate, env override, key,
  missing `go.sum`, empty dir, errors swallowed) and `main.test.ts` (save
  runs after a failed run).
- Rebuild and commit `dist/`.
- Docs: README (input, the 0.9.0 minimum, growth note) and a PR to
  go-gremlins/gremlins updating `docs/docs/usage/ci/github-action.md`,
  linked from this repo's PR.

## Left to the builder

- Exact `@actions/cache` API calls and how it reports errors (check its
  current docs).
