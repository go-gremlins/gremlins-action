# Step Outputs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose the results of a Gremlins run as step outputs by passing `--ci-output "$GITHUB_OUTPUT"` to `gremlins unleash` when the resolved Gremlins version supports it.

**Architecture:** `main.ts` builds one `Version` and hands it to `Artifact` and `Gremlins`. `Gremlins.run()` prepends `--ci-output "<GITHUB_OUTPUT>"` to the user's args when the version is >= 0.8.0 and `GITHUB_OUTPUT` is set; Gremlins writes the outputs itself. `action.yaml` declares the outputs as documentation.

**Tech Stack:** TypeScript, `@actions/core`, `@actions/exec`, `semver`, vitest, ts-mockito.

**Spec:** `docs/superpowers/specs/2026-12-14-step-outputs-design.md`

## Global Constraints

- Minimum Gremlins version for the flag: `0.8.0` (`semver.gte(raw, '0.8.0')`).
- The action parses nothing and never touches `--output`, `.gremlins.yaml` or `GREMLINS_*`.
- Exit-code handling unchanged.
- No new dependency (`semver` is already one).
- Commit `dist/` (`npm run package`) with every source change.
- Conventional commits referencing `(#6)`. VCS is jj (colocated): `jj commit -m ...`, bookmark `feat/step-outputs-6`.
- Code and comments in English; doc comments on public APIs only.

## Review Focus

- **User passes their own `--ci-output` in `args`** — theirs must win (last flag wins in cobra), so ours goes *before* the args. Asserted by the ordering in Task 1's "passes the flag" test.
- **Path with spaces** (self-hosted runner work dir) — must be quoted. Test in Task 1.
- **`GITHUB_OUTPUT` unset** (local runs, `act`) — no flag, one info line, run unchanged. Test in Task 1.
- **Pre-release / old pinned versions** (`0.7.0`) — no flag, one info line. Test in Task 1; integration check in Task 2.
- **Windows runner path** (`D:\a\_temp\...`) — `@actions/exec` keeps single backslashes inside double quotes (`argStringToArray` re-appends `\` before non-quote chars), the same way the quoted `bin` path already works. No extra test; the existing `bin` quoting covers the mechanism.

---

### Task 1: Pass `--ci-output` from `Gremlins.run()`

**Files:**
- Modify: `src/gremlins.ts`, `src/main.ts`
- Test: `__tests__/gremlins.test.ts`
- Rebuild: `dist/`

**Interfaces:**
- Consumes: `Version.getRaw(): Promise<string>` (clean `X.Y.Z`), `githubClient(token)` from `src/version.ts`; `Artifact(context, v?: Version)`.
- Produces: `new Gremlins(ctx: Context, artifact: Artifact, version: Version)`; `run(): Promise<number>` unchanged.

- [ ] **Step 1: Write the failing tests** in `__tests__/gremlins.test.ts`

Add `const version = mock(Version)`; reset it in `afterEach`; in `beforeEach` default `when(version.getRaw()).thenResolve('0.8.0')` and `vi.stubEnv('GITHUB_OUTPUT', '')`; `vi.unstubAllEnvs()` in `afterEach`. Construct every `Gremlins` with `instance(version)` as the third argument (existing three tests keep their expectations, since `GITHUB_OUTPUT` is empty there). New tests:

```ts
it('passes --ci-output before the args when supported', async () => {
  vi.stubEnv('GITHUB_OUTPUT', '/runner/out')
  when(context.getInputs()).thenReturn({ workdir: undefined, args: '--silent', version: '0.8.0', token: '' })
  await new Gremlins(instance(context), instance(artifact), instance(version)).run()
  expect(exec).toHaveBeenCalledWith('"path/to/go" unleash --ci-output "/runner/out" --silent', [], {})
})

it('quotes a GITHUB_OUTPUT path with spaces', async () => {
  vi.stubEnv('GITHUB_OUTPUT', '/my runner/out')
  // no args
  expect(exec).toHaveBeenCalledWith('"path/to/go" unleash --ci-output "/my runner/out"', [], {})
})

it('skips --ci-output before Gremlins 0.8.0', async () => {
  vi.stubEnv('GITHUB_OUTPUT', '/runner/out')
  when(version.getRaw()).thenResolve('0.7.0')
  expect(exec).toHaveBeenCalledWith('"path/to/go" unleash', [], {})
  expect(core.info).toHaveBeenCalledWith(expect.stringContaining('0.8.0'))
})

it('skips --ci-output without GITHUB_OUTPUT', async () => {
  // GITHUB_OUTPUT '' from beforeEach, version 0.8.0
  expect(exec).toHaveBeenCalledWith('"path/to/go" unleash', [], {})
  expect(core.info).toHaveBeenCalledWith(expect.stringContaining('GITHUB_OUTPUT'))
})
```

Add `vi.mock('@actions/core')` and the `core` / `Version` imports.

- [ ] **Step 2: Run** `npx vitest run __tests__/gremlins.test.ts` — Expected: the four new tests FAIL (no flag in command line / constructor arity).

- [ ] **Step 3: Implement** in `src/gremlins.ts`

Add `private version: Version` as the third constructor parameter. Add a private `async ciOutputFlag(): Promise<string>` returning `--ci-output "<path>"` or `''`, logging one `core.info` line when skipping: one message naming `GITHUB_OUTPUT` when it is unset/empty, one naming the resolved version and `0.8.0` when too old. Build the command line as `"${bin}" unleash ${flag} ${args}` with whitespace collapsed by the existing `.trim()` plus no double spaces (filter empty parts and `join(' ')`). Name the `'0.8.0'` constant (e.g. `CI_OUTPUT_SINCE`).

In `src/main.ts`: build `const { version, token } = context.getInputs()`, `const v = new Version(version, githubClient(token))`, pass `v` to `new Artifact(context, v)` and `new Gremlins(context, artifact, v)`.

- [ ] **Step 4: Run** `npm test` — Expected: all PASS (including `main.test.ts`, whose `Context` mock throws before any of this runs).

- [ ] **Step 5: Run** `npm run all` — Expected: typecheck, lint, format, package and tests pass; `dist/index.js` changed.

- [ ] **Step 6: Commit**: `jj commit -m "feat: expose Gremlins results as step outputs (#6)"` (include spec, plan and `dist/`), then `jj bookmark create feat/step-outputs-6 -r @-`.

### Task 2: Declare outputs, document them, check them in CI

**Files:**
- Modify: `action.yaml`, `README.md`, `.github/workflows/test.yml`

**Interfaces:**
- Consumes: the flag from Task 1; key names and minimum versions from the spec's Keys table.
- Produces: nothing code-facing.

- [ ] **Step 1: Confirm undeclared outputs pass through.** Read actions/runner's handling of `GITHUB_OUTPUT` for node actions (file-command processing, `SetOutputFileCommand`) and check that outputs reach `steps.<id>.outputs` without being declared in `action.yml`. Record the finding (with source link) for the PR description. If they are filtered, stop and report: the spec's "a new key never breaks the action" assumption changes.

- [ ] **Step 2: `action.yaml`** — add an `outputs:` block with the 14 keys in spec order (`test-efficacy` … `mutants-runnable`, `report`). Each `description` says what it is; the six 0.9.0 keys end with `(Gremlins 0.9.0+)`; `report` says it is set only when `--output` is; `mutants-total` notes it excludes not-covered mutants on 0.8.0.

- [ ] **Step 3: `README.md`** — add an `## Outputs` section after `## Customization`: one sentence that outputs need Gremlins 0.8.0+ and are set even when a threshold fails the run, but not when Gremlins fails before reporting; the Keys table from the spec; the 0.8.0 `mutants-total` caveat; and an example:

```yaml
- id: gremlins
  uses: go-gremlins/gremlins-action@v2
- run: echo "Efficacy ${{ steps.gremlins.outputs.test-efficacy }}%"
```

- [ ] **Step 4: `test.yml`** — in the first job give the action step `id: unleash` and add a step that fails unless `steps.unleash.outputs.test-efficacy` and `steps.unleash.outputs.mutants-runnable` are non-empty (pass both via `env:`, never inline `${{ }}` in `run:` — zizmor). In `versions`, give the step `id: unleash` and, only for `expect: 0.7.0` rows, check `test-efficacy` is empty. In `threshold-failure`, extend the check to require a non-empty `test-efficacy`.

- [ ] **Step 5: Run** `npx prettier --check action.yaml README.md .github/workflows/test.yml` and, if available, `zizmor .github/workflows/test.yml` — Expected: clean.

- [ ] **Step 6: Commit**: `jj commit -m "docs: declare and document the step outputs (#6)"`; move the bookmark to `@-`. Note in the PR that the `mutants-runnable` check fails until Gremlins 0.9.0 is released as `latest`.

### Task 3: Docs PR on go-gremlins/gremlins

**Files:**
- Modify (in `../gremlins`): `docs/docs/usage/ci/github-action.md`

- [ ] **Step 1: New change from `main@origin`** in `../gremlins` (jj or git, whichever that repo uses).
- [ ] **Step 2: Add an Outputs section** mirroring the README's (table, minimum versions, caveat, example), linking to the `--ci-output` flag docs in `docs/docs/usage/commands/unleash/index.md`.
- [ ] **Step 3: Commit and open the PR** (`docs: document gremlins-action step outputs`), then link it from this repo's PR.
