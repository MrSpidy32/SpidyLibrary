# TASK: Perform an Exhaustive Codebase Deep Analysis

Analyze the entire current project and create `CODEBASE_DEEP_ANALYSIS.md`.

This is a forensic-level technical analysis, not a basic code review.

## Requirements

1. Recursively inspect every relevant source file.
2. Analyze every class, function, method, module and component.
3. Trace imports and dependencies across the entire codebase.
4. Identify execution paths and data flow.
5. Explain how individual modules communicate.
6. Identify tightly coupled components.
7. Document global variables, shared state and singleton patterns.
8. Identify duplicated implementations.
9. Identify dead code and unused imports.
10. Identify complex or difficult-to-maintain logic.

## For Every Function

Document:
- Exact file path.
- Function name.
- Parameters and types.
- Return values.
- Internal implementation.
- Called functions.
- External dependencies.
- Side effects.
- Exceptions.
- Potential edge cases.

## Architecture Analysis

Explain:
- Application entry points.
- Initialization sequence.
- Runtime lifecycle.
- Component relationships.
- Internal interfaces.
- Data structures.
- Event flows.
- Background processing.
- External integrations.

Include Mermaid diagrams where useful.

## Code Preservation

Do not modify any existing source files.

Do not replace actual implementation with assumptions.

Reference exact file paths and line numbers wherever possible.

## Deliverable

Create only `CODEBASE_DEEP_ANALYSIS.md`.

The final document must enable another developer to understand the internal implementation without repeatedly browsing the source code.
