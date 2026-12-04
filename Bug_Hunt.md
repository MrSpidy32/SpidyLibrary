# TASK: Perform Exhaustive Bug Hunting and Root Cause Analysis

Inspect the entire project and identify actual and potential software defects.

Create `BUG_HUNTING.md`.

## Investigation Areas

- Runtime exceptions.
- Incorrect conditional logic.
- Null and undefined handling.
- Race conditions.
- Concurrency problems.
- Memory leaks.
- Resource leaks.
- Infinite loops.
- Incorrect asynchronous operations.
- Deadlocks.
- Incorrect error handling.
- Invalid state transitions.
- Incorrect API handling.
- Database consistency issues.
- File handling problems.
- Platform compatibility.
- Unexpected input handling.
- Boundary conditions.

## For Each Bug

Include:

- Unique bug ID.
- Affected file.
- Function or component.
- Exact problematic code.
- Expected behavior.
- Actual or suspected behavior.
- Root cause.
- Conditions required to reproduce.
- Reproduction steps.
- Severity.
- Suggested correction.
- Regression test recommendation.

## Verification

Run existing tests where possible.

Use static analysis and existing diagnostic tools.

Do not invent runtime failures from code inspection alone.

Classify findings as:
- Confirmed.
- Reproducible.
- Potential.
- Needs investigation.

## Restrictions

Do not modify source code.

Do not introduce dependencies.

Do not delete or overwrite project files.

Create only `BUG_HUNTING.md`.
