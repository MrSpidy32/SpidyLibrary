# TASK: Generate a Complete Git Development History Archive

Inspect the Git repository and create `GIT_HISTORY_ARCHIVE.md`.

## Collect

- Repository information.
- Current branch.
- Current commit hash.
- All available branches.
- Tags and releases.
- Commit history.
- Commit authors and timestamps.
- Commit messages.
- Merge history.
- File creation and deletion history.
- Important modifications.
- Reverted changes.
- Architectural transitions.

## Analyze

Identify:
- Major development milestones.
- Important feature additions.
- Bug fixes.
- Breaking changes.
- Refactoring operations.
- Configuration changes.
- Dependency upgrades.
- Abandoned implementations.
- Repeated problem areas.

## Preserve Raw Information

Include complete commit hashes and exact commit messages.

Use Git history to reconstruct important implementation changes.

Do not claim that a commit introduced a feature without examining its diff.

Do not expose private credentials or sensitive information contained in historical files.

Do not modify Git history or repository state.

Create only `GIT_HISTORY_ARCHIVE.md`.
