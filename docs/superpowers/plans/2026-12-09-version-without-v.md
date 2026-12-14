# Version Without Leading v Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `version: 0.7.0` resolves the `v0.7.0` release, like `version: v0.7.0`.

**Architecture:** `Version.getRelease()` builds the tag URL from
`v${semver.valid(version)}`, which normalizes both spellings to the `v` tag.

**Tech Stack:** TypeScript, semver, vitest, ts-mockito, ncc.

**Spec:** `docs/superpowers/specs/2026-12-09-version-without-v-design.md`

## Global Constraints

- VCS is jj (colocated with git); branch from `main`.
- Commit `dist/` with the source change (`npm run package`).
- Conventional commit referencing the issue: `fix: accept a version input without the leading v (#67)`.
- The error message keeps the user's raw input: `Cannot find Gremlins release ${version}`.

## Review Focus

- `v2.3.4` still hits `.../tags/v2.3.4` (existing test `returns specific release` covers it).
- `getRaw()` on input `2.3.4` returns `2.3.4` (it derives from `get()`; covered by Task 1's test via `get()`).
- Ranges (`~2.3`) and `latest` are untouched (existing tests).

---

### Task 1: Normalize the exact-version tag

**Files:**
- Modify: `src/version.ts` (`getRelease`)
- Test: `__tests__/version.test.ts`
- Modify: `dist/` (regenerated)

- [ ] **Step 1: Write the failing test** next to `returns specific release`:

```ts
it('returns specific release when the version has no leading v', async () => {
  when(httpClientMock.getJson(`${RELEASES}/tags/v2.3.4`)).thenResolve(
    response(200, SINGLE_RELEASE_RESPONSE)
  )

  const version = new Version('2.3.4', instance(httpClientMock))

  expect(await version.get()).toEqual('v2.3.4')
})
```

- [ ] **Step 2: Run it** — `npx vitest run __tests__/version.test.ts` — expect FAIL with `Cannot find Gremlins release 2.3.4`.

- [ ] **Step 3: In `getRelease`, use `` `${RELEASES_URL}/tags/v${semver.valid(version)}` `` as the URL.** Leave the error message as is.

- [ ] **Step 4: Run `npm run all`** — expect typecheck, lint, format, package and all tests to pass.

- [ ] **Step 5: Commit** source, test and `dist/`:

```bash
jj commit -m "fix: accept a version input without the leading v (#67)"
```

### Task 2: User docs

**Files:**
- Modify: `README.md` footnote ¹ (line 55)
- Modify (other repo): `../gremlins/docs/docs/usage/ci/github-action.md` footnote `[^1]` (line 38)

- [ ] **Step 1: README** — change "a fixed version like `v0.1.2`" to "a fixed version like `v0.1.2` or `0.1.2`". Run `npm run format`; fold into the Task 1 commit (`jj squash`) so the fix and its docs ship together.

- [ ] **Step 2: Gremlins docs** — same wording change in `../gremlins/docs/docs/usage/ci/github-action.md`, on a branch off its `main`, commit `docs: a Gremlins action version can omit the leading v`.

- [ ] **Step 3: PRs** — open the gremlins-action PR (`Closes #67`), open the gremlins docs PR, and link each from the other.
