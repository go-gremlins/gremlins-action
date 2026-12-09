# Verify the downloaded Gremlins archive against checksums.txt (#66)

## Intent

`Artifact.extractToFolder()` runs whatever the download returns. A truncated
or tampered archive should fail loudly, not run. Every Gremlins release
(v0.1.0 to v0.8.0, checked) publishes a goreleaser `checksums.txt`.

## Goals

- On a fresh download, fetch `checksums.txt` for the same release, compute the
  archive's SHA-256 and fail before extracting if the archive is not listed or
  the hash differs.
- A missing `checksums.txt` is an error, not a skip.

## Non-goals

- Re-verifying tool-cache hits (verified when cached).
- Signature verification (cosign/GPG).

## Approaches

1. **`downloadTool` for `checksums.txt` + `node:crypto`** (picked): reuses the
   download path and its existing mock; no new dependency.
2. Fetch `checksums.txt` with `HttpClient`: avoids a temp file but adds a
   second download mechanism and mock.
3. GitHub API asset digests: not available for older releases.

## Design

- In `extractToFolder`, after the archive download, download
  `${DOWNLOAD_URL}/v${release}/checksums.txt`.
- Parse lines `<sha256>  <filename>` and look up the archive's filename.
- Hash the archive with `crypto.createHash('sha256')`.
- Not listed or mismatch: throw an error naming the file and, on mismatch,
  the expected and actual hashes. Nothing is extracted or cached.
- No Gremlins version check is needed: all supported releases have the file.

## Tests (first)

Real fixture archive and checksums in `__tests__/fixtures/`: a match
extracts; a mismatch throws without extracting; a missing filename throws; a
failed checksums download throws; a cache hit downloads nothing.

## Docs

One sentence in `README.md`, and a matching PR on go-gremlins/gremlins for
`docs/docs/usage/ci/github-action.md`, linked from this repo's PR.
