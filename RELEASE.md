# Release Process

This project uses tag-driven releases with GitHub Actions.

## Versioning

- Semantic Versioning (SemVer) is required.
- Release tags must be prefixed with `v` (example: `v0.2.0`).
- Update `CHANGELOG.md` before cutting a release.

## Preconditions

1. `main` is stable and CI is green.
2. Release notes are drafted in `CHANGELOG.md` under the target version.
3. Breaking changes are clearly documented.

## Release Checklist

```bash
bun install
bun run lint
bun run typecheck
bun run test
bun run build
```

Then:

1. Update `package.json` version.
2. Move changelog items from `Unreleased` to the new version section.
3. Commit release prep changes.
4. Create and push tag:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

## GitHub Release Automation

On `v*` tags, the release workflow will:

- run lint, typecheck, tests
- compile release binaries
- publish a GitHub Release
- attach platform-specific binaries as release assets

Asset naming format:

- `pocket-agents-<tag>-<os>-<arch>`
- Examples: `pocket-agents-v0.2.0-linux-x64`, `pocket-agents-v0.2.0-macos-arm64`

Latest release page for users:

- [https://github.com/treyorr/pocket-agents/releases/latest](https://github.com/treyorr/pocket-agents/releases/latest)

## Post-Release

- Verify assets download and run correctly.
- Announce the release.
- Open a new `Unreleased` section in `CHANGELOG.md` for next cycle.
