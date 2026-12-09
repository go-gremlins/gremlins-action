# Document PR diff runs, --fail-on and exit codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** README and gremlins.dev document PR `--diff` runs, `--fail-on` and the exit code reference; the gremlins.dev action page becomes a valid, current copy of the README.

**Architecture:** Docs only. One PR here (README), one PR in go-gremlins/gremlins (two Markdown pages), each linking the other.

**Tech Stack:** Markdown; MkDocs Material with `mkdocs-macros-plugin` on the Gremlins side.

**Spec:** `docs/superpowers/specs/2026-12-09-document-diff-fail-on-exit-codes-design.md`

## Global Constraints

- Exit code link: `https://gremlins.dev/latest/usage/commands/unleash/#exit-codes`. Never copy the table.
- `--fail-on` needs Gremlins v0.8.0 or later; codes 19 and 20 arrived in v0.8.0.
- Workflow examples use `actions/checkout@v7`, `actions/setup-go@v7`, `go-gremlins/gremlins-action@v2`.
- No code and no `dist/` change.
- Conventional commit `docs: ... (#70)`; VCS is jj.

## Review Focus

- `${{ github.base_ref }}` on gremlins.dev: `mkdocs-macros-plugin` renders `{{ ... }}` as Jinja, so the expression can vanish or break the build. Task 2 checks the built HTML.
- The PR example must actually work: `pull_request` trigger, `fetch-depth: 0`, `--diff "origin/${{ github.base_ref }}"`; a shallow clone has no `origin/<base>` to diff against.
- `--fail-on` values must be the real ones: `timed-out`, `errored`, `flaky`.
- gremlins.dev "latest" is deployed from a Gremlins release, so the page changes go live only with the next Gremlins release; say so in the Gremlins PR.

---

### Task 1: README

**Files:**
- Modify: `README.md` (new "Pull requests" section after "Customization"; "Failing the build")

- [ ] **Step 1: Add "## Pull requests"** with a full workflow: `on: pull_request`, `runs-on: ubuntu-latest`, `actions/checkout@v7` with `fetch-depth: 0`, `actions/setup-go@v7` (`go-version: stable`), and the action with `args: --diff "origin/${{ github.base_ref }}"`. One sentence: only changed code is mutated, and full history is needed so the base branch exists to diff against.
- [ ] **Step 2: Extend "Failing the build"**: after the thresholds example, add `--fail-on` (example `args: --fail-on timed-out,errored`), stating it needs Gremlins v0.8.0+ and fails on mutants the tests never judged. Replace the closing link with one to the exit code reference. Add a note: `version: latest` can pick up new failure codes (19 and 20 came with v0.8.0); pin a version or range for stable behavior.
- [ ] **Step 3: Verify**: read the rendered README with `gh markdown-preview` or by eye; every YAML block parses (`python3 -c 'import yaml,sys; ...'` on each extracted block, or `yq`).
- [ ] **Step 4: Commit**: `jj commit -m "docs: document PR diff runs, --fail-on and exit codes (#70)"` with the spec and this plan included.

### Task 2: gremlins.dev pages (in `../gremlins`)

**Files:**
- Modify: `docs/docs/usage/ci/github-action.md` (rewrite)
- Modify: `docs/docs/usage/commands/unleash/index.md:417` (`actions/checkout@v4` → `@v7`)

- [ ] **Step 1: New change from `main@origin`** in `../gremlins` (`jj new main@origin` or a git branch, whichever that repo uses).
- [ ] **Step 2: Rewrite `github-action.md`** from the README, keeping the page's front matter and the MkDocs footnote syntax (`[^1]`): intro linking the action, example usage (valid workflow, `@v2`), SHA pinning, the checksum sentence (from #474), Customization table with `token` (descriptions as in the README, no "Te version"), Pull requests, Failing the build. Link the exit codes with the site-relative path `../commands/unleash/index.md#exit-codes`.
- [ ] **Step 3: Protect `${{ }}` from macros**: add `render_macros: false` to the page's front matter.
- [ ] **Step 4: Fix `unleash/index.md:417`** to `actions/checkout@v7`.
- [ ] **Step 5: Verify**: `cd docs && mkdocs build --strict -d /private/tmp/claude-501/s/352106619173/scratchpad/site` succeeds, and `grep -c 'github.base_ref' .../site/usage/ci/github-action/index.html` is ≥ 1 with the `${{` intact.
- [ ] **Step 6: Commit**: `docs: document PR diff runs, --fail-on and exit codes in the GitHub Action page`.

### Task 3: PRs

- [ ] **Step 1:** Push and open the gremlins PR (body: what changed, refs go-gremlins/gremlins-action#70, note it goes live with the next Gremlins release).
- [ ] **Step 2:** Push and open this repo's PR (`Closes #70`, link the gremlins PR); then edit the gremlins PR body to link back.
- [ ] **Step 3:** Both PRs' checks green.
