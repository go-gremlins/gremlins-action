# Gremlins Action

The official [GitHub Action](https://github.com/features/actions)
for [Gremlins](https://github.com/go-gremlins/gremlins).

[![GitHub release (latest by semver)](https://img.shields.io/github/v/release/go-gremlins/gremlins-action?logo=github)](https://github.com/go-gremlins/gremlins-action/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/go-gremlins/gremlins-action/test.yml?branch=main&logo=github)](https://github.com/go-gremlins/gremlins-action/actions/workflows/test.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/go-gremlins/gremlins-action/badge)](https://scorecard.dev/viewer/?uri=github.com/go-gremlins/gremlins-action)
[![Codecov](https://img.shields.io/codecov/c/github/go-gremlins/gremlins-action?logo=codecov)](https://codecov.io/gh/go-gremlins/gremlins-action)

## Example usage

```yaml
name: gremlins

on:
  pull_request:
  push:

jobs:
  gremlins:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-go@v7
        with:
          go-version: stable
      - uses: go-gremlins/gremlins-action@v2
        with:
          version: latest
          args: --tags="tag1,tag2"
          workdir: test/dir
```

To pin the action to an exact commit, as some organizations require, use the
release's commit SHA and keep the version in a comment so Dependabot can
update it:

```yaml
      - uses: go-gremlins/gremlins-action@9b296c3e06c03adbf216c63ebdcdbb6e78aa94e6 # v2.0.1
```

The action verifies every Gremlins archive it downloads against the
release's `checksums.txt` and fails the step if the SHA-256 does not match.
From Gremlins 0.9.2, it also checks that `checksums.txt` was signed by the
Gremlins release workflow, and fails the step if the signature is missing or
wrong. This needs Sigstore's public keys, from `tuf-repo-cdn.sigstore.dev`: if
the runner can't fetch them, the action logs a warning and relies on the
checksum alone. Behind a proxy, set `NODE_USE_ENV_PROXY: 1` in the step's `env`
so that the keys are fetched through `HTTPS_PROXY`.

## Customization

| Name           | Type     | Default        | Description                   |
|----------------|----------|----------------|-------------------------------|
| `version`**¹** | `string` | `latest`       | Gremlins version to use       |
| `args`         | `string` |                | Flags for `gremlins unleash`  |
| `workdir`      | `string` | `.`            | Working dir, relative to root |
| `token`**²**   | `string` |                | Deprecated, ignored           |
| `cache`**³**   | `bool`   | `false`        | Cache the test map            |

> **¹** Can be `latest`, a fixed version like `v0.1.2` or `0.1.2`, or a semver
> range like `~0.2`, which resolves to the newest matching release (e.g. `v0.2.2`).
>
> **²** The action resolves and downloads Gremlins from github.com without a
> token, on GitHub Enterprise too. Runners need to reach `github.com` and
> `release-assets.githubusercontent.com`. Checking signatures also needs
> `tuf-repo-cdn.sigstore.dev`.
>
> **³** Needs Gremlins 0.9.0 or newer. See [Caching the test map](#caching-the-test-map).

## Outputs

With Gremlins 0.8.0 or newer, the action exposes the results of the run as
step outputs. They are set even when a threshold fails the step, and left
unset when Gremlins fails before reporting (a build error, a failing test
baseline), finds no mutants in scope, or is given a `--diff` that matches no
file in the run.

| Output                  | Description                                    | Gremlins |
|-------------------------|------------------------------------------------|----------|
| `test-efficacy`         | Test efficacy, in percent                      | 0.8.0    |
| `mutations-coverage`    | Mutations coverage, in percent                 | 0.8.0    |
| `mutants-total`**¹**    | Every mutant, whatever its status              | 0.8.0    |
| `mutants-killed`        | Killed mutants                                 | 0.8.0    |
| `mutants-lived`         | Lived mutants                                  | 0.8.0    |
| `mutants-not-covered`   | Not covered mutants                            | 0.8.0    |
| `mutants-not-viable`    | Not viable mutants                             | 0.8.0    |
| `mutants-timed-out`     | Timed out mutants                              | 0.9.0    |
| `mutants-run-timed-out` | Run timed out mutants                          | 0.9.0    |
| `mutants-errored`       | Errored mutants                                | 0.9.0    |
| `mutants-flaky`         | Flaky mutants                                  | 0.9.0    |
| `mutants-equivalent`    | Equivalent mutants (`--detect-equivalent`)     | 0.11.0   |
| `mutants-skipped`       | Skipped mutants                                | 0.9.0    |
| `mutants-runnable`      | Runnable mutants (dry run)                     | 0.9.0    |
| `report`                | Absolute path of the `--output` JSON report    | 0.8.0    |

> **¹** From 0.9.0 the per-status outputs add up to `mutants-total`. On 0.8.0
> it counts only killed, lived and not viable mutants.

`report` is set only when you pass `--output`. A later step reads the outputs
through the step's `id`:

```yaml
    - id: gremlins
      uses: go-gremlins/gremlins-action@v2
    - env:
        EFFICACY: ${{ steps.gremlins.outputs.test-efficacy }}
      run: echo "Test efficacy: $EFFICACY%"
```

## Pull requests

To mutate only the code a pull request changes, pass Gremlins' `--diff` the
base branch. Check out the full history, so the base branch is there to diff
against:

```yaml
name: gremlins

on:
  pull_request:

jobs:
  gremlins:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: actions/setup-go@v7
        with:
          go-version: stable
      - uses: go-gremlins/gremlins-action@v2
        with:
          args: --diff "origin/${{ github.base_ref }}"
```

## Caching the test map

With `--test-selection`, Gremlins builds a map of which tests execute which
lines. Building it is slow, and every CI runner starts without one. Set
`cache: true` to keep the map between runs:

```yaml
    - uses: go-gremlins/gremlins-action@v2
      with:
        cache: true
        args: --test-selection
```

The action restores the map before the run and saves it after, even when the
run fails its thresholds. It points `GREMLINS_UNLEASH_TEST_MAP_DIR` at
`$RUNNER_TEMP/gremlins-cache`, or caches your own directory if the workflow
sets that variable. The variable takes precedence over an
`unleash.test-map-dir` set in `.gremlins.yaml`, so with `cache: true` Gremlins
keeps its map in the cached directory. Don't pass `--test-map-dir` in `args`
with `cache: true`: the flag wins over the variable, and the action would cache
the wrong directory.

Before Gremlins 0.10.0 the variable is `GREMLINS_CACHE_DIR` and the key
`cache-dir`. The action sets the variable your Gremlins version reads. If your
workflow sets `GREMLINS_CACHE_DIR`, the action still caches that directory, and
Gremlins 0.10.0 or later warns you to rename it.

Pull requests restore maps saved on their base branch, so
runs on `main` warm the cache for every pull request.

Each run saves a new cache entry, and GitHub evicts the oldest once the
repository reaches its cache limit (10 GB by default). Only the test map is
cached: Gremlins' result cache (`--cache-dir`) stays yours to manage. The
cache needs Gremlins 0.9.0 or newer; older versions run without it and log a
warning.

## Runaway mutants

A mutant can turn a loop into one that never ends and allocates on every
pass. With a worker per CPU, a few of those can use up the runner's memory
before their timeout fires, and the job dies with no result. Cap each
mutant's test run with `--test-memory-limit` (Gremlins 0.8.0 or later):

```yaml
    - uses: go-gremlins/gremlins-action@v2
      with:
        args: --test-memory-limit=2G
```

Gremlins ends a test run that goes over the limit and reports its mutant as
`ERRORED`, then goes on with the rest. Choose a limit that, multiplied by the
number of workers, fits in the runner's memory. Such a mutant fails the step
from Gremlins v0.11.0 on; before that, only with `--fail-on errored` (see
[Failing the build](#failing-the-build)).
See [`--test-memory-limit`](https://gremlins.dev/latest/usage/commands/unleash/#test-memory-limit)
for how Gremlins measures memory.

## Failing the build

The step fails whenever Gremlins exits with a non-zero code. To fail the
job when mutation testing results are too low, pass Gremlins' thresholds in
`args`:

```yaml
    - uses: go-gremlins/gremlins-action@v2
      with:
        args: --threshold-efficacy 80 --threshold-mutant-coverage 70
```

Gremlins exits with an error when test efficacy or mutant coverage (in
percent) is below the given value. Before Gremlins 0.10.0,
`--threshold-mutant-coverage` is called `--threshold-mcover`.

Timed out, errored and flaky mutants have no verdict and count toward neither.
From Gremlins v0.11.0 on, errored and flaky mutants fail the step
by default, and timed out ones don't. To fail on those too, use `--fail-on`.
Your list replaces the default one, so name every status that should fail the
step:

```yaml
    - uses: go-gremlins/gremlins-action@v2
      with:
        args: --fail-on timed-out,errored,flaky
```

To let none of them fail the step, pass `--fail-on=`. Before v0.11.0 none
of them does unless `--fail-on` names it. The flag needs v0.8.0 or later, and
`flaky` v0.9.0 or later.

The [exit code reference](https://gremlins.dev/latest/usage/commands/unleash/#exit-codes)
says what each code means.

> **Note:** with `version: latest`, a new Gremlins release can add failure
> codes (v0.8.0 added 19, when the tests judged no mutant, and 20, when `--diff`
> matched no file Gremlins walked). Pin a version or a range for stable
> behavior.

## Verifying a release

Releases from v2.2.0 on are immutable: once published, a release's tag can't
be moved or deleted, and GitHub signs an attestation that ties the tag to its
commit. Check one with the GitHub CLI:

```sh
gh release verify v2.2.0 --repo go-gremlins/gremlins-action
```

`v2` moves to each new v2 release, so it can't carry its own attestation. To
use a reference that never changes, pin a full version such as `@v2.2.0`, or
its commit SHA.
