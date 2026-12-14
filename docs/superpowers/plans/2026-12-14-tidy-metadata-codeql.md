# Tidy package.json metadata and the CodeQL workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring `package.json` to v2.1.0 with accurate keywords and strip the CodeQL template down to what runs.

**Architecture:** Metadata and workflow edits only; no runtime code changes, so no unit test applies. Verification is the full `npm run all` plus a workflow audit.

**Tech Stack:** npm, GitHub Actions, zizmor.

**Spec:** `docs/superpowers/specs/2026-12-14-tidy-metadata-codeql-design.md`

## Global Constraints

- `version`: `2.1.0`.
- `keywords`: `["actions", "node", "gremlins", "mutation-testing", "go"]`.
- Workflow keeps its triggers, schedule, `permissions`, SHA pins with version comments and `persist-credentials: false`.
- No change to `src/`, `dist/`, `__tests__/`, README.
- Commit: `ci: tidy package.json metadata and the CodeQL workflow (#72)`.

## Review Focus

- `package-lock.json` must carry `2.1.0` in both its top-level `version` and `packages[""].version`, and no dependency entries may change.
- Removing Autobuild must not leave `analyze` without `init` before it.

---

### Task 1: Tidy metadata and CodeQL workflow

**Files:**
- Modify: `package.json` (`version`, `keywords`)
- Modify: `package-lock.json` (version fields only, via npm)
- Modify: `.github/workflows/codeql-analysis.yml`
- Add: this plan and the spec

- [ ] **Step 1:** Edit `package.json` per Global Constraints, then run `npm install --package-lock-only`.
      Check: `git diff package-lock.json` shows only the two `version` lines changed.
- [ ] **Step 2:** In `codeql-analysis.yml`, delete the header comment block, the comment under `pull_request`, the matrix comments, every template comment in `steps`, and the `Autobuild` step. Steps left: Checkout, Initialize CodeQL, Perform CodeQL Analysis.
- [ ] **Step 3:** Run `npm run all`. Expected: exits 0 and `git status` shows no `dist/` change.
- [ ] **Step 4:** Run `zizmor .github/workflows/codeql-analysis.yml` if installed. Expected: no new findings compared to `main`. Otherwise check it parses: `ruby -ryaml -e 'YAML.load_file(ARGV[0])' .github/workflows/codeql-analysis.yml` exits 0.
- [ ] **Step 5:** Commit the four files with the message from Global Constraints.
