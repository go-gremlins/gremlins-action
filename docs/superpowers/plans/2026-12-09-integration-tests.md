# Integration Tests for Versions and Threshold Failure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CI proves on a real runner that pinned versions (with and without `v`) and a semver range resolve to the right release, and that an unreachable threshold fails the step.

**Architecture:** Two Linux-only jobs added to `.github/workflows/test.yml`. `versions` runs the action per matrix entry and greps `gremlins --version`; `threshold-failure` runs it with `continue-on-error` and checks the step outcome.

**Tech Stack:** GitHub Actions YAML, actionlint, zizmor.

**Spec:** `docs/superpowers/specs/2026-12-09-integration-tests-design.md`

## Global Constraints

- Pin actions by the same SHAs the `test` job uses: checkout `3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`, setup-go `d8cbb8045d7f43706b9177cceb36c1f91a6644d5 # v7.1.0`.
- `persist-credentials: false` on checkout; no new `permissions` (workflow-level `contents: read` stays).
- `runs-on: ubuntu-latest` only.
- Matrix values reach shell through `env:`, never inline `${{ }}` in `run:`.
- No change to `src/`, `dist/`, `test/` or the README.

## Review Focus

- `~0.6` must resolve to a 0.6.x release, not latest: `expect: '0.6.'` catches a fallback to latest (0.8.0).
- The threshold job must fail if the action unexpectedly passes: the check step compares `outcome` to `failure`, not `conclusion` (which is `success` under `continue-on-error`).
- The threshold failure must come from Gremlins, not from a broken download: the check also needs `gremlins` on the PATH; `gremlins --version` before the outcome check confirms setup succeeded.

---

### Task 1: Add `versions` and `threshold-failure` jobs

**Files:**
- Modify: `.github/workflows/test.yml` (append after the `test` job)

**Interfaces:**
- Consumes: the action's `version`, `args`, `workdir` inputs; it adds `gremlins` to the PATH.
- Produces: nothing used by later tasks.

- [ ] **Step 1: Add the `versions` job**

```yaml
  versions: # pinned versions and ranges resolve to the right release
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        include:
          - { version: v0.7.0, expect: 0.7.0 }
          - { version: 0.7.0, expect: 0.7.0 }
          - { version: '~0.6', expect: '0.6.' }
    steps:
      # checkout + setup-go exactly as in `test`
      - uses: ./
        with:
          version: ${{ matrix.version }}
          workdir: test
      - name: Check the resolved version
        env:
          EXPECT: ${{ matrix.expect }}
        run: gremlins --version | tee /dev/stderr | grep -F "$EXPECT"
```

- [ ] **Step 2: Add the `threshold-failure` job**

Same checkout + setup-go, then:

```yaml
      - id: unleash
        uses: ./
        continue-on-error: true
        with:
          version: latest
          args: --threshold-efficacy 100
          workdir: test
      - name: Check Gremlins ran and failed the step
        env:
          OUTCOME: ${{ steps.unleash.outcome }}
        run: |
          gremlins --version
          test "$OUTCOME" = failure
```

- [ ] **Step 3: Lint**

Run: `actionlint .github/workflows/test.yml && zizmor .github/workflows/test.yml`
Expected: no errors, no new zizmor findings.

- [ ] **Step 4: Commit and push, then check CI**

```bash
jj describe -m "ci: integration test a pinned version, a range and a threshold failure (#71)"
```

Push a branch and open the PR. Expected on the PR run: all three `versions` entries and `threshold-failure` green; in the `threshold-failure` log, the `unleash` step shows Gremlins' efficacy below threshold.
