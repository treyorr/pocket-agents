# Open Source Readiness Checklist

This checklist tracks the minimum professional baseline before public launch.

## Legal and Policy

- [x] `LICENSE`
- [x] `CODE_OF_CONDUCT.md`
- [x] `SECURITY.md`
- [x] `CONTRIBUTING.md`
- [x] `SUPPORT.md`
- [x] `GOVERNANCE.md`

## Community Workflow

- [x] Issue templates (`bug_report`, `feature_request`)
- [x] Pull request template
- [x] `CODEOWNERS`
- [x] Changelog policy (`CHANGELOG.md`)
- [x] Release playbook (`RELEASE.md`)

## Engineering Hygiene

- [x] CI workflow for tests and build
- [x] Tagged release workflow for binary artifacts
- [x] Readme links to community and process docs

## Pre-Launch Gaps to Resolve

- [ ] Baseline lint backlog exists in existing source files; decide whether to clean up now or keep lint non-blocking until post-launch.
- [ ] Baseline TypeScript typecheck backlog exists in existing source files; decide whether to clean up now or keep typecheck non-blocking until post-launch.
- [ ] `DESIGN_GUIDELINES.md` is referenced in `AGENTS.md` but not currently present.
- [ ] `IMPLEMENTATION_PLAN.md` is referenced in `AGENTS.md` but not currently present.
- [ ] Confirm repository-level GitHub settings (branch protection, required checks, merge strategy, signed tags).
- [ ] Confirm Discussions are enabled if you want support questions outside issues.
