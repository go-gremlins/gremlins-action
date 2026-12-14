# Integration test a pinned version, a range and a threshold failure (#71)

## Intent

`test.yml` only checks that `version: latest` exits 0 on four OSes. Nothing
on a real runner proves that a pinned version (with or without the `v`) or a
semver range resolves to the right release, or that a failed threshold fails
the step.

## Goals / non-goals

- Goal: a pinned version with and without `v`, and a range, each run and
  resolve to the expected release.
- Goal: an unreachable threshold makes the action step fail.
- Non-goal: more OSes or arches (the existing matrix covers downloads);
  changes to `src/` or the test Go module.

## Approaches

- **Assert the resolved version with `gremlins --version` (picked):** the
  action puts the binary on the PATH, so a follow-up step can grep its output.
- Only check that the step exits 0: does not tell `~0.6` resolving to 0.6
  from resolving to latest.
- Add a version output to the action: a feature, out of scope (see #6).

## Design

Two new Linux-only jobs in `.github/workflows/test.yml`, same pinned
checkout/setup-go as `test`, `persist-credentials: false`, workflow-level
`contents: read`:

1. `versions`: matrix of `{ version, expect }` =
   `{v0.7.0, 0.7.0}`, `{0.7.0, 0.7.0}`, `{~0.6, 0.6.}`. Run the action in
   `test`, then fail unless `gremlins --version` contains `expect`.
2. `threshold-failure`: run the action (`id: unleash`) with
   `--threshold-efficacy 100` and `continue-on-error: true`; the next step
   fails unless `steps.unleash.outcome == 'failure'`. 100 is unreachable
   because the `a > b` → `a >= b` mutant survives the module's test.

Matrix values reach `run:` through `env:`, not inline `${{ }}`, for zizmor.
Internal CI only: no README or gremlins.dev change.
