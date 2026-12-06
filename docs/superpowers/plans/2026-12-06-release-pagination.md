# Paginated Release Lookup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve `latest` with `GET /releases/latest`, and resolve semver ranges against every page of `GET /releases`.

**Architecture:** Everything changes inside the private methods of `Version` in `src/version.ts`. `latest` and `''` get their own one-request path. Ranges walk the pages through the `Link` header, then call `semver.maxSatisfying`. The public API (`get`, `getRaw`, `githubClient`) does not change.

**Tech Stack:** TypeScript (ESM), `@actions/http-client`, `semver`, vitest + ts-mockito.

**Spec:** `docs/superpowers/specs/2026-12-06-release-pagination-design.md`

## Global Constraints

- No new dependency. Use the `@actions/http-client` already in place.
- Touch only `src/version.ts`, `__tests__/version.test.ts` and the rebuilt `dist/`. `check-dist.yml` fails if `dist/` is stale.
- Error messages, verbatim: `Cannot find Gremlins releases.`, `Impossible to find latest release.`, `Impossible to find version ${version}`.
- Exact versions keep using `${RELEASES_URL}/tags/${version}` unchanged.
- VCS is jj (colocated). Commit with `jj commit -m ...`, not git.

## Review Focus

1. `Link` header with only `rel="prev"`/`rel="last"`/`rel="first"`, no `next`: the loop must stop. Test in Task 2 (the last page's `Link` header has only `prev`).
2. A page after the first returns non-2xx: throw `Cannot find Gremlins releases.`, don't return a partial result. Test in Task 2.
3. `/releases/latest` returns 404 (no releases yet): throw. Covered by the existing `throws when there are no releases (NOT FOUND)` test, which uses `anyString()`.
4. Empty-string version behaves like `latest`. Test in Task 1.
5. Range input when the first page carries no `Link` header (fewer than 100 releases, which is today's case): one request, then stop. Covered by the existing range tests once their URL is updated in Task 2.

---

### Task 1: `latest` uses `/releases/latest`

**Files:**
- Modify: `src/version.ts` (`resolveVersion`, add `getLatestTag`)
- Test: `__tests__/version.test.ts`

**Interfaces:**
- Produces: `private async getLatestTag(): Promise<string>` on `Version`.

- [ ] **Step 1: Update and add tests**

Change `returns latest release` to mock `https://api.github.com/repos/go-gremlins/gremlins/releases/latest` with `response(200, SINGLE_RELEASE_RESPONSE)` and expect `'v2.3.4'`. Add:

```ts
it('returns latest release when version is empty', async () => {
  when(httpClientMock.getJson(`${RELEASES}/latest`)).thenResolve(
    response(200, SINGLE_RELEASE_RESPONSE)
  )
  expect(await new Version('', instance(httpClientMock)).get()).toEqual('v2.3.4')
})
```

Change `throws when latest cannot be matched` to mock `${RELEASES}/latest` with `response(200, { tag_name: 'not valid' })`, still expecting a reject.
Change `throws when there are no releases (empty list)` to a range input (`'~1'`), because `latest` no longer lists releases. (Task 2 updates its URL, and `anyString()` already covers it.)
Add `const RELEASES = 'https://api.github.com/repos/go-gremlins/gremlins/releases'` at the top of the `describe` block, and use it in the edited tests only.

- [ ] **Step 2: Run, expect failures**

Run: `npx vitest run __tests__/version.test.ts`
Expected: the latest/empty tests FAIL (ts-mockito returns `null` for the unmocked `/latest` URL).

- [ ] **Step 3: Implement**

In `resolveVersion`, when `version === 'latest' || version === ''`, return `this.getLatestTag()` before listing anything. `getLatestTag` calls `getJson<GitHubRelease>(`${RELEASES_URL}/latest`)`. It throws `Cannot find Gremlins releases.` on a missing result or a non-2xx status (same check as `getAllTags`). It throws `Impossible to find latest release.` when `semver.valid(tag_name)` is null, and otherwise returns `tag_name`. Remove the old `latest` branch in `resolveVersion` that called `maxSatisfying(allTags, '')`, since it can no longer be reached.

- [ ] **Step 4: Run, expect pass**

Run: `npx vitest run __tests__/version.test.ts`
Expected: all PASS.

- [ ] **Step 5: Commit**

`jj commit -m "fix: resolve latest Gremlins release via /releases/latest (#54)"`

### Task 2: Ranges follow pagination

**Files:**
- Modify: `src/version.ts` (`getAllTags`, add `nextPageUrl`)
- Test: `__tests__/version.test.ts`
- Rebuild: `dist/`

**Interfaces:**
- Consumes: `RELEASES` test constant from Task 1.
- Produces: `function nextPageUrl(link: string | undefined): string | undefined` (module-private) in `src/version.ts`.

- [ ] **Step 1: Update and add tests**

Update the URL in `returns max satisfying release, when range is specified` and `throws when range cannot be satisfied` to `${RELEASES}?per_page=100`. Add a helper to the test that builds a response with a `link` header:

```ts
function page<T>(result: T, link?: string): TypedResponse<T> {
  const r = response(200, result)
  return link ? { ...r, headers: { ...r.headers, link } } : r
}
```

Add:

```ts
it('resolves a range against releases on later pages', async () => {
  const page2 = `${RELEASES}?per_page=100&page=2`
  when(httpClientMock.getJson(`${RELEASES}?per_page=100`)).thenResolve(
    page([{ tag_name: 'v0.7.0' }], `<${page2}>; rel="next", <${page2}>; rel="last"`)
  )
  when(httpClientMock.getJson(page2)).thenResolve(
    page([{ tag_name: 'v0.2.2' }], `<${RELEASES}?per_page=100&page=1>; rel="prev"`)
  )
  expect(await new Version('~0.2', instance(httpClientMock)).get()).toEqual('v0.2.2')
})

it('throws when a later page of releases fails', async () => {
  const page2 = `${RELEASES}?per_page=100&page=2`
  when(httpClientMock.getJson(`${RELEASES}?per_page=100`)).thenResolve(
    page([{ tag_name: 'v0.7.0' }], `<${page2}>; rel="next"`)
  )
  when(httpClientMock.getJson(page2)).thenResolve(response(500, []))
  await expect(new Version('~0.7', instance(httpClientMock)).get()).rejects.toThrow(
    'Cannot find Gremlins releases.'
  )
})
```

- [ ] **Step 2: Run, expect failures**

Run: `npx vitest run __tests__/version.test.ts`
Expected: the range tests FAIL (the unmocked `?per_page=100` URL resolves to `null`).

- [ ] **Step 3: Implement**

`getAllTags` starts at `${RELEASES_URL}?per_page=100`. While a URL is set, it fetches it, applies the existing status/result check (throw `Cannot find Gremlins releases.`), appends the `tag_name` values, and sets the URL to `nextPageUrl(res.headers.link as string | undefined)`. `nextPageUrl` returns the URL in `<...>` for the `rel="next"` entry, using a regex such as `/<([^>]+)>;\s*rel="next"/`, and `undefined` otherwise.

- [ ] **Step 4: Run all checks**

Run: `npm run build && npm run format-check && npm run lint && npm test`
Expected: all PASS, coverage as before or higher.

- [ ] **Step 5: Rebuild dist**

Run: `npm run package`
Expected: `dist/index.js` changes, and `git diff --stat dist` shows only `dist/` files.

- [ ] **Step 6: Commit**

`jj commit -m "fix: follow pagination when resolving Gremlins version ranges (#54)"`
