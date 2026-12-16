# Test Map Cache Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An opt-in `cache` input that restores Gremlins' test map before `gremlins unleash` and saves it afterwards.

**Architecture:** A new `TestMapCache` class in `src/cache.ts` owns the cache directory, key, version gate and all `@actions/cache` calls. `main.ts` calls `restore()` before `gremlins.run()` and `save()` in a `finally`. Neither method throws.

**Tech Stack:** TypeScript, `@actions/cache` (^6.3.0), `@actions/core`, Node `crypto`/`fs`, vitest + ts-mockito.

**Spec:** `docs/superpowers/specs/2026-12-16-test-map-cache-design.md`

## Global Constraints

- Input `cache`, default `false`. Off means no cache call and no `GREMLINS_CACHE_DIR` change.
- Minimum Gremlins version for the cache: `0.9.0` (below it: warn, skip).
- Default dir: `$RUNNER_TEMP/gremlins-cache`; a workflow-set `GREMLINS_CACHE_DIR` wins.
- Restore prefix: `gremlins-testmap-<os>-<arch>-<sha256 of <workdir>/go.sum>-`; a missing `go.sum` hashes to the fixed value `nogosum`. Save key: prefix + `<GITHUB_RUN_ID>-<GITHUB_RUN_ATTEMPT>`.
- `<os>`/`<arch>` come from `Context.platform()`/`Context.arch()`.
- A cache failure never fails the step and never replaces Gremlins' own error.
- Commit `dist/` with every source change (`npm run package`). Conventional commits referencing `(#57)`. VCS is jj.

## Review Focus

1. `cache: true` without `--test-selection`: the dir is empty after the run, save is skipped with an info line, step result unchanged. (Task 1 test `skips save when the directory is empty`.)
2. Gremlins fails its thresholds: the map is still saved and the step fails with Gremlins' message, not a cache one. (Task 2 test `saves the cache after a failed run`.)
3. A relative `GREMLINS_CACHE_DIR` set by the workflow: Gremlins resolves it against `workdir` (its cwd), so the action must cache the same absolute path. (Task 1 test `resolves a relative GREMLINS_CACHE_DIR against workdir`.)
4. Cache service unavailable (GHES without cache, `act`): warning, run goes on. (Task 1 test `warns and skips when the cache service is unavailable`.)
5. Version lookup or `@actions/cache` throwing inside `restore()`/`save()`: warning, no throw. (Task 1 tests `restore never throws`, `save never throws`.)

---

### Task 1: `cache` input and `TestMapCache`

**Files:**
- Modify: `action.yaml` (new input after `token`)
- Modify: `src/context.ts` (`Inputs.cache: boolean`, read with `core.getBooleanInput('cache')`)
- Modify: `__tests__/context.test.ts` (`returns the correct inputs` expects `cache`)
- Create: `src/cache.ts`
- Create: `__tests__/cache.test.ts`
- Modify: `package.json`, `package-lock.json` (`npm install @actions/cache@^6.3.0`)

**Interfaces:**
- Consumes: `Context.getInputs()` (`workdir`, new `cache`), `Context.platform()`, `Context.arch()`, `Version.getRaw(): Promise<string>`.
- Produces: `export class TestMapCache { constructor(ctx: Context, version: Version); restore(): Promise<void>; save(): Promise<void> }`.

- [ ] **Step 1: Write the failing tests** in `__tests__/cache.test.ts`. Mock `@actions/core` and `@actions/cache` with `vi.mock`; ts-mockito for `Context`/`Version` (as `gremlins.test.ts` does); a real temp dir (`fs.mkdtempSync`) as `RUNNER_TEMP` and `workdir`; `vi.stubEnv` for `RUNNER_TEMP`, `GITHUB_RUN_ID=42`, `GITHUB_RUN_ATTEMPT=1`, and `GREMLINS_CACHE_DIR` (stub to `undefined` by default). Default context: platform `linux`, arch `amd64`, version `0.9.0`, `cache: true`, `isFeatureAvailable` → `true`. Tests:
  - `does nothing when cache is off`: `restore()` + `save()` → no `restoreCache`/`saveCache` call, `process.env.GREMLINS_CACHE_DIR` unset.
  - `sets GREMLINS_CACHE_DIR under RUNNER_TEMP and restores by prefix`: with `go.sum` content `x` in workdir, `restoreCache` called with `([<RUNNER_TEMP>/gremlins-cache], 'gremlins-testmap-linux-amd64-<sha256("x")>-42-1', ['gremlins-testmap-linux-amd64-<sha256("x")>-'])`; env var equals that dir.
  - `hashes a missing go.sum to a fixed value`: prefix is `gremlins-testmap-linux-amd64-nogosum-`.
  - `caches a workflow-set GREMLINS_CACHE_DIR`: absolute path stubbed → it is the restored path and is left unchanged.
  - `resolves a relative GREMLINS_CACHE_DIR against workdir`: `gc` → path `<workdir>/gc`.
  - `warns and skips below Gremlins 0.9.0`: version `0.8.2` → `core.warning` called, no cache calls on restore or save, env var unset.
  - `warns and skips when the cache service is unavailable`: `isFeatureAvailable` → `false`, same assertions.
  - `saves under the run key after restore`: a file in the dir → `saveCache([dir], '...-42-1')`.
  - `skips save when the directory is empty`: no file → no `saveCache`, `core.info` called.
  - `restore never throws`: `getRaw` rejects → resolves, `core.warning` called; then `save()` makes no `saveCache` call.
  - `save never throws`: `saveCache` rejects → resolves, `core.warning` called.

- [ ] **Step 2: Run** `npx vitest run __tests__/cache.test.ts` → FAIL (module `../src/cache` not found).

- [ ] **Step 3: Add the input and implement `TestMapCache`.**
  - `action.yaml`: `cache: { required: false, default: 'false', description: 'Cache the --test-selection test map between runs (Gremlins 0.9.0+)' }`.
  - `src/context.ts`: add `cache` to `Inputs` and `getInputs()`; update the context test.
  - `src/cache.ts`: `restore()` computes dir and key once, stores them in a private field (`undefined` = disabled), so `save()` only acts after a successful gate. Wrap each method body in `try/catch` → `core.warning`. Use `semver.lt(release, '0.9.0')` like `gremlins.ts`; constants for the min version, key prefix and `nogosum`. Empty-dir check: `fs.readdir` on the dir, treating ENOENT as empty.

- [ ] **Step 4: Run** `npx vitest run __tests__/cache.test.ts __tests__/context.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
npm run package
jj describe -m "feat: add the cache input and the test map cache (#57)" && jj new
```

### Task 2: Wire the cache into `main`

**Files:**
- Modify: `src/main.ts`
- Modify: `__tests__/main.test.ts`

**Interfaces:**
- Consumes: `TestMapCache` from Task 1.

- [ ] **Step 1: Write the failing tests** in `__tests__/main.test.ts`. Add `vi.mock('../src/cache', ...)` returning `{ restore: vi.fn(), save: vi.fn() }`; let the `Gremlins` mock's `run` reject when a hoisted flag is set. Tests:
  - `restores before the run and saves after`: `restore` invocation order < `run` < `save` (`mock.invocationCallOrder`); `TestMapCache` constructed with the shared `Version` instance.
  - `saves the cache after a failed run`: `run` rejects with `Error('thresholds')` → `save` called and `core.setFailed` called with `'thresholds'`.

- [ ] **Step 2: Run** `npx vitest run __tests__/main.test.ts` → FAIL (`TestMapCache` never constructed).

- [ ] **Step 3: Implement** in `run()`: `const cache = new TestMapCache(context, v)`; `await cache.restore()`; `try { await gremlins.run() } finally { await cache.save() }`.

- [ ] **Step 4: Run** `npm run all` → typecheck, lint and all tests PASS.

- [ ] **Step 5: Commit**

```bash
npm run package
jj describe -m "feat: restore and save the test map around the run (#57)" && jj new
```

### Task 3: User documentation

**Files:**
- Modify: `README.md` (Customization table + a short `## Caching the test map` section)
- External: PR to go-gremlins/gremlins, `docs/docs/usage/ci/github-action.md`

- [ ] **Step 1: README.** Add `` `cache` | `bool` | `false` | Cache the test map between runs (Gremlins 0.9.0+) `` to the inputs table. New section: an example with `cache: true` and `args: --test-selection`; the map lives in `$RUNNER_TEMP/gremlins-cache` unless `GREMLINS_CACHE_DIR` is set; PRs restore caches saved on their base branch, so runs on `main` warm them; it is saved after failed runs too; every run saves a new entry until GitHub evicts old ones (10 GB per repository); only the test map, not `--cache-dir`.

- [ ] **Step 2: Verify** `npx prettier --check README.md` passes.

- [ ] **Step 3: Commit**

```bash
jj describe -m "docs: document the cache input (#57)" && jj new
```

- [ ] **Step 4: Gremlins docs PR.** In a go-gremlins/gremlins checkout, mirror Step 1 in `docs/docs/usage/ci/github-action.md`; open the PR with `gh pr create` and note its URL for this repo's PR body. Ask the user before pushing or opening it.
