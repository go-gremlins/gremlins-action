# Fail the Step on a Thrown Non-Error Value Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `run()` fails the step for every caught value, not only `Error`s.

**Architecture:** One-line fallback in the `catch` of `src/main.ts`, pinned
by a new test that mocks `Context` to throw and imports `main`.

**Tech Stack:** TypeScript, vitest, `@actions/core`, ncc.

**Spec:** `docs/superpowers/specs/2026-12-09-non-error-failure-design.md`

## Global Constraints

- `Error` values keep reporting `error.message`.
- Commit `dist/` with the source change (`check-dist.yml`).
- Commit message: `fix: fail the step on a thrown non-Error value (#68)`.
- VCS is jj; the change `wvtmllpt` (on `main@origin`) already holds the spec.

## Review Focus

- A thrown string fails the step with that string — covered by Task 1.
- A thrown `Error` still reports only its message — covered by Task 1.
- A rejected promise from `gremlins.run()` goes through the same `catch`
  as a sync throw; the `Context` constructor throw exercises the same branch,
  so no separate test.

---

### Task 1: Fallback for non-Error values

**Files:**
- Create: `__tests__/main.test.ts`
- Modify: `src/main.ts:28`
- Rebuild: `dist/`

**Interfaces:** none (`run()` stays private and runs on import).

- [ ] **Step 1: Write the failing test**

`main.ts` runs `run()` at import and doesn't await it, so each test resets
modules, sets the value to throw, imports `../src/main`, and waits.

```ts
import * as core from '@actions/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@actions/core')
const thrown = vi.hoisted(() => ({ value: undefined as unknown }))
vi.mock('../src/context', () => ({
  // function, not arrow: vitest constructs it with `new`
  Context: vi.fn(function () {
    throw thrown.value
  }),
}))

describe('main', () => {
  beforeEach(() => vi.resetModules())

  it('fails the step with the message of a thrown Error', async () => {
    thrown.value = new Error('boom')
    await import('../src/main')
    await vi.waitFor(() => expect(core.setFailed).toHaveBeenCalledWith('boom'))
  })

  it('fails the step with a thrown non-Error value', async () => {
    thrown.value = 'boom'
    await import('../src/main')
    await vi.waitFor(() => expect(core.setFailed).toHaveBeenCalledWith('boom'))
  })
})
```

- [ ] **Step 2: Run it and see the non-Error case fail**

Run: `npx vitest run __tests__/main.test.ts`
Expected: the Error case PASSES, the non-Error case FAILS (`setFailed` not called).

- [ ] **Step 3: Implement the fallback in `src/main.ts`**

`core.setFailed(error instanceof Error ? error.message : String(error))`

- [ ] **Step 4: Run the whole suite and the build**

Run: `npm run all`
Expected: typecheck, format, lint, package and all tests pass; `dist/index.js` changes.

- [ ] **Step 5: Commit**

```bash
jj describe -m "fix: fail the step on a thrown non-Error value (#68)"
jj st   # expect: spec, plan, __tests__/main.test.ts, src/main.ts, dist/*
```
