# Link Gremlins' Exit Code Reference Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fail the step with the exit code and a link to the exit code reference when `gremlins unleash` exits non-zero.

**Architecture:** `Gremlins.run()` runs `exec` with `ignoreReturnCode: true` and throws its own `Error` on a non-zero code. `main.ts` already turns that error into `core.setFailed`.

**Tech Stack:** TypeScript, `@actions/exec`, vitest, ts-mockito.

**Spec:** `docs/superpowers/specs/2026-12-14-exit-code-link-design.md`

## Global Constraints

- Message, exactly: `Gremlins exited with code N, see https://gremlins.dev/latest/usage/commands/unleash/#exit-codes`
- Fail on every non-zero code. Exit code 0 succeeds.
- No per-code text, no version gate, no README change.
- VCS is jj (colocated with git). Branch from `main`.
- Commit `dist/` with the source change (`npm run package`).
- Commit message: `feat: link Gremlins' exit code reference when the run fails (#69)`

## Review Focus

- Exit code 130 (interrupted) and other codes above 20 still fail with the link. Covered by a test that uses 130.
- The code is still returned as resolved on success, so `run()` keeps `Promise<number>`.

---

### Task 1: Fail with the code and the link

**Files:**
- Modify: `src/gremlins.ts`
- Test: `__tests__/gremlins.test.ts`

**Interfaces:**
- Produces: `Gremlins.run(): Promise<number>`. It resolves 0 on success and rejects with the message above otherwise.

- [ ] **Step 1: Write the failing tests**

In `beforeEach`, add `vi.mocked(exec).mockResolvedValue(0)`. The automock returns `undefined`, which the new check would treat as a failure. In the three existing tests, add `ignoreReturnCode: true` to the expected options: `{ ignoreReturnCode: true }`, and `{ ignoreReturnCode: true, cwd: 'test/dir' }` for the workdir test. Then add:

```ts
it('fails with the exit code and a link to the exit code reference', async () => {
  vi.mocked(exec).mockResolvedValue(130)
  const gremlins = new Gremlins(instance(context), instance(artifact))

  await expect(gremlins.run()).rejects.toThrow(
    'Gremlins exited with code 130, see https://gremlins.dev/latest/usage/commands/unleash/#exit-codes'
  )
})

it('resolves with exit code 0', async () => {
  const gremlins = new Gremlins(instance(context), instance(artifact))

  await expect(gremlins.run()).resolves.toBe(0)
})
```

- [ ] **Step 2: Run the tests and check that they fail**

Run: `npx vitest run __tests__/gremlins.test.ts`
Expected: the three option expectations and the 130 test FAIL.

- [ ] **Step 3: Implement it in `src/gremlins.ts`**

Initialize `execOptions` with `{ ignoreReturnCode: true }`. Hold the reference URL in a module constant (`EXIT_CODES_URL`). When `exec` returns a non-zero code, throw the Global Constraints message. Otherwise return the code. Add a one-line comment on why: Gremlins exit codes carry meaning that the docs explain.

- [ ] **Step 4: Run all checks**

Run: `npm run all`
Expected: typecheck, format, lint, package and tests all pass, and `dist/` is regenerated.

- [ ] **Step 5: Commit the source, the test and `dist/`**

```bash
jj commit -m "feat: link Gremlins' exit code reference when the run fails (#69)"
```
