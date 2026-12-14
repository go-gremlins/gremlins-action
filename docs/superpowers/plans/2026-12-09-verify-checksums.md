# Verify Gremlins Archive Checksums Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fail the action before extraction when a freshly downloaded Gremlins archive is not listed in, or does not match, the release's `checksums.txt`.

**Architecture:** `Artifact.extractToFolder()` downloads `checksums.txt` next to the archive with the same `downloadTool`, hashes the archive with `node:crypto`, and throws on a missing entry or mismatch. Cache hits return before this path and are untouched.

**Tech Stack:** TypeScript, `@actions/tool-cache`, `node:crypto`, `node:fs`, vitest, ts-mockito.

**Spec:** `docs/superpowers/specs/2026-12-09-verify-checksums-design.md`

## Global Constraints

- No new dependency: `crypto.createHash('sha256')` from Node.
- A missing `checksums.txt` is an error, not a skip.
- Only fresh downloads are verified; a tool-cache hit is not.
- Commit `dist/` (`npm run package`) with the source change.
- Conventional commits referencing `(#66)`. VCS is jj (bookmark `feat/verify-checksums-66`).
- Code and comments in English; doc comments on public APIs only.

## Review Focus

- **Uppercase hex in `checksums.txt`** — goreleaser writes lowercase; compare case-insensitively so a valid file never fails. Test in Task 1.
- **Windows line endings / trailing blank line in `checksums.txt`** — must still parse. Test in Task 1 (`\r\n` + trailing newline).
- **Another archive's name containing ours as a substring** (e.g. `x_gremlins_1.2.3_linux_amd64.tar.gz`) — must match the exact filename column, not a substring. Test in Task 1.
- **Mismatch must not cache** — `extractTar` and `cacheDir` never called, so a bad binary is never stored for later runs. Asserted in the mismatch test.
- **Checksums download 404** — `downloadTool` rejects; the error propagates and nothing is extracted. Test in Task 1.

---

### Task 1: Verify the archive against `checksums.txt`

**Files:**
- Modify: `src/artifact.ts` (`getExePath` passes `release` and filename; `extractToFolder`; new private `verifyChecksum`)
- Test: `__tests__/artifact.test.ts`

**Interfaces:**
- Consumes: `downloadTool(url): Promise<string>` (mocked in tests).
- Produces: private `verifyChecksum(archivePath: string, filename: string, checksumsUrl: string): Promise<void>` — throws `Error` on missing entry or mismatch. Checksums URL: `${DOWNLOAD_URL}/v${release}/checksums.txt`.

Test setup (decided here): write real files to a `fs.mkdtempSync(path.join(os.tmpdir(), 'gremlins-art-'))` dir in `beforeEach`. The archive file holds any bytes (e.g. `'fake archive'`); `WANT_ARCHIVE_PATH` becomes its path. A helper `writeChecksums(content: string)` writes `checksums.txt` there. `mockDownTool.mockImplementation(url => url.endsWith('/checksums.txt') ? checksumsPath : archivePath)`. A helper `sha256(path)` computes the expected digest. `const linuxFilename = \`gremlins_${WANT_VERSION}_linux_${WANT_ARCH}.tar.gz\``; `const art = () => new Artifact(instance(context), instance(versionMock))`. Default `beforeEach` checksums: `${sha256(archive)}  gremlins_1.2.3_linux_amd64.tar.gz\n${sha256(archive)}  gremlins_1.2.3_windows_amd64.tar.gz\n`.

- [ ] **Step 1: Write the failing tests**

Update the two "downloads and caches" tests: `mockDownTool` called 2 times, with `wantUrl` and `${WANT_ARTIFACT_BASE_URL}/checksums.txt`. Add (platform `linux`):

```ts
it('fails without extracting when the checksum does not match', async () => {
  writeChecksums(`${'0'.repeat(64)}  ${linuxFilename}\n`)
  await expect(art().getExePath()).rejects.toThrow(
    `checksum mismatch for ${linuxFilename}: expected ${'0'.repeat(64)}, got ${sha256(archivePath)}`
  )
  expect(mockExtractTar).not.toHaveBeenCalled()
  expect(mockCacheDir).not.toHaveBeenCalled()
})

it('fails when the archive is not listed in checksums.txt', async () => {
  writeChecksums(`${sha256(archivePath)}  x_${linuxFilename}\n`)
  await expect(art().getExePath()).rejects.toThrow(
    `${linuxFilename} is not listed in checksums.txt`
  )
  expect(mockExtractTar).not.toHaveBeenCalled()
})

it('fails when checksums.txt cannot be downloaded', async () => {
  mockDownTool.mockImplementation(async (url) => {
    if (url.endsWith('/checksums.txt')) throw new Error('Unexpected HTTP response: 404')
    return archivePath
  })
  await expect(art().getExePath()).rejects.toThrow('404')
  expect(mockExtractTar).not.toHaveBeenCalled()
})

it('accepts uppercase hashes and CRLF line endings', async () => {
  writeChecksums(`${sha256(archivePath).toUpperCase()}  ${linuxFilename}\r\n\r\n`)
  await art().getExePath()
  expect(mockExtractTar).toHaveBeenCalledWith(archivePath)
})
```

Cache-hit tests already assert `mockDownTool` called 0 times; keep them.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run __tests__/artifact.test.ts`
Expected: FAIL — new tests resolve instead of rejecting; download count is 1, not 2.

- [ ] **Step 3: Implement**

In `extractToFolder(url, filename, release)` (or pass the checksums URL): after `downloadTool(url)`, `await this.verifyChecksum(archivePath, filename, checksumsUrl)`, then extract. `verifyChecksum`: download, read with `fs.promises.readFile(..., 'utf8')`, split on `/\r?\n/`, split each line on whitespace, find the entry whose second field `=== filename`; compute `createHash('sha256').update(await readFile(archivePath)).digest('hex')`; compare lowercased. Error messages exactly as in the tests. Log `core.info(\`Verified ${filename} against checksums.txt\`)` on success.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS; `src/artifact.ts` coverage unchanged at 100% lines.

- [ ] **Step 5: Lint, package, commit**

Run: `npm run all` — Expected: exits 0, `dist/index.js` updated.

```bash
jj commit -m "feat: verify the downloaded Gremlins archive against checksums.txt (#66)"
```

### Task 2: User docs

**Files:**
- Modify: `README.md` (after the pinning paragraph, before `## Customization`)
- Modify (other repo): `../gremlins/docs/docs/usage/ci/github-action.md` (after "Example usage" code block)

- [ ] **Step 1: Add to `README.md`**

```markdown
The action verifies every Gremlins archive it downloads against the
release's `checksums.txt` and fails the step if the SHA-256 does not match.
```

- [ ] **Step 2: Run `npm run format` and confirm `README.md` unchanged by it; commit**

```bash
jj commit -m "docs: mention checksum verification in the README (#66)"
```

- [ ] **Step 3: Gremlins docs PR**

In `../gremlins` (jj; its working copy has an unrelated modified `.gremlins.yaml` — do not include it): new change on `main@origin`, add the same sentence to `docs/docs/usage/ci/github-action.md`, commit `docs: mention checksum verification in the GitHub Action page`, push a bookmark and open a PR. Ask the user before pushing or opening either PR. Link it from this repo's PR body.
