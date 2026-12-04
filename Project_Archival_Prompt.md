# TASK: Generate a Complete Project Knowledge Archive in ONE Markdown File

You are required to perform an exhaustive analysis of the entire current project/workspace and document absolutely everything in a single Markdown file named:

`PROJECT_FULL_DOCUMENTATION.md`

## 1. Primary Objective

Create a complete, self-contained knowledge archive of the current project.

This is NOT a normal README, summary, or brief technical overview.

The objective is to preserve every possible detail about the project so that another AI agent or developer can understand, maintain, debug, modify, rebuild, and continue development without needing access to previous conversations or explanations.

**There is NO WORD LIMIT, TOKEN LIMIT, OR DOCUMENTATION LENGTH LIMIT.**

Prioritize completeness over brevity.

Do not omit information just to keep the file short.

## 2. Inspect the Entire Project

Recursively inspect the entire workspace, including:

- All directories and subdirectories.
- Every source code file.
- Configuration files.
- Environment and dependency files.
- Build scripts.
- Shell scripts.
- Python, Java, JavaScript, TypeScript, HTML, CSS, YAML, JSON, TOML, XML, SQL, and other files.
- Dockerfiles and container configurations.
- CI/CD pipelines and GitHub Actions.
- Database schemas, migrations, and raw data.
- API implementations and integrations.
- Documentation and existing README files.
- Tests and test fixtures.
- Assets and static resources.
- Hidden configuration files.
- Git configuration and repository metadata where relevant.
- Deployment and infrastructure configurations.

Do not inspect only the obvious source directories.

Identify files that are ignored by Git, hidden, generated, binary, or otherwise easy to overlook.

For large directories, inspect their contents systematically.

## 3. Document Everything

Include the following sections in the Markdown file.

### A. Project Overview
- Project name.
- Purpose and objectives.
- Main functionality.
- Current development status.
- Project architecture.
- Technologies and frameworks.
- Programming languages.
- Runtime requirements.
- Supported platforms.

### B. Complete Directory Structure
- Full directory tree.
- Every relevant file.
- Purpose of every directory.
- Purpose of every file.
- Explain unusual naming conventions.

### C. Complete Source Code Archive
**CRITICAL: Preserve the COMPLETE source code.**

For every readable source code file:

1. Include its exact relative path.
2. Include its complete contents.
3. Preserve all functions, classes, imports, comments, decorators, constants, and definitions.
4. Do not truncate long files.
5. Do not replace code with summaries.
6. Do not use placeholders such as:
   - `...`
   - `rest of code`
   - `implementation omitted`
   - `same as above`
   - `existing code`
7. Use appropriate Markdown code fences with language identifiers.
8. Preserve original formatting wherever possible.

The Markdown archive must contain the actual source code, not merely references to files.

### D. Configuration and Environment
Document all configuration files in full.

Include:
- Application settings.
- Environment variable names and descriptions.
- Default values where available.
- Dependency versions.
- Runtime configurations.
- Database connections (redact credentials).
- API endpoint configurations.
- Feature flags.
- Build and deployment settings.

Never expose passwords, private keys, access tokens, API secrets, session cookies, or other credentials. Preserve variable names and mark secret values as `[REDACTED]`.

### E. Dependencies and Packages
For every dependency:
- Package name.
- Exact installed or declared version.
- Purpose.
- Where it is used.
- Whether it is required or optional.
- Important compatibility requirements.

Include complete dependency manifests and lockfiles where they are text-based and relevant.

### F. Functions, Classes and Modules
Document every function, class, module, and major component.

Include:
- Name.
- File location.
- Purpose.
- Parameters.
- Parameter types.
- Return values.
- Internal logic.
- Dependencies.
- Side effects.
- Error handling.
- Relationships with other components.

### G. APIs and Integrations
Document every API endpoint and integration.

Include:
- HTTP methods.
- Routes.
- Request parameters.
- Headers.
- Authentication.
- Request body examples.
- Response structures.
- Error responses.
- External services.
- Webhooks.
- Rate limits where known.

### H. Database and Raw Data
Preserve:
- Database schemas.
- Table definitions.
- Column definitions.
- Indexes.
- Relationships.
- Migrations.
- SQL queries.
- JSON configuration/data files.
- Seed data.
- Data models.
- Sample records and fixtures.

Include complete raw text data wherever practical.

### I. Execution and Deployment
Document:
- Installation procedure.
- Setup commands.
- Build commands.
- Startup commands.
- Runtime commands.
- Environment setup.
- Docker instructions.
- Deployment procedure.
- CI/CD workflow.
- Required permissions.
- Port configurations.
- Background services.

Include complete, copy-pasteable commands.

### J. Project Logic and Workflows
Explain all major application workflows step by step.

Document:
- Data flow.
- Control flow.
- Internal communication.
- Event handling.
- Scheduling.
- Background tasks.
- File processing.
- Authentication flows.
- Error recovery.
- Important algorithms.

### K. Error Handling and Known Issues
Include:
- Known bugs.
- Potential issues.
- TODO comments.
- FIXME comments.
- Warnings.
- Deprecated components.
- Workarounds.
- Compatibility problems.
- Incomplete implementations.

Do not invent issues. Distinguish confirmed problems from potential risks.

### L. Testing
Document:
- Test files.
- Test cases.
- Testing frameworks.
- Test commands.
- Fixtures.
- Mocking.
- Expected behavior.
- Known test failures.
- Coverage information if available.

### M. Git and Development History
Where Git history is available, document:
- Current branch.
- Current commit.
- Recent commits.
- Major architectural changes.
- Important development decisions.
- Existing branches and relevant tags.

### N. Current Project State
Describe precisely:
- What currently works.
- What is partially implemented.
- What is unfinished.
- What is broken.
- What needs to be developed next.
- Any known blockers.

### O. AI Developer Handoff
Create a comprehensive handoff section for future AI agents.

Include:
- How to understand the project.
- Important files to inspect first.
- Architectural rules.
- Coding conventions.
- Development constraints.
- Important implementation details.
- Existing decisions that must not be accidentally reversed.
- How to run and test changes.
- Things that should not be modified without understanding their dependencies.
- Suggested next development tasks.

## 4. Raw Data Preservation Rules

This archive must be as close as possible to a complete textual snapshot of the project.

Preserve:
- Original file contents.
- Exact commands.
- Configuration values.
- Code comments.
- Schemas.
- Constants.
- Regex patterns.
- SQL statements.
- API examples.
- Error messages.
- Important log samples.
- Dependency versions.

Do not unnecessarily paraphrase technical information.

For binary files, document:
- File path.
- File type.
- File size.
- Purpose, if identifiable.
- Relevant metadata.
- Whether the file is required to rebuild the project.

Do not attempt to convert binary files into meaningless text.

## 5. Accuracy and Verification

Before finishing:

1. Verify that every relevant project file has been accounted for.
2. Verify that every readable source file has its complete contents included.
3. Verify that no code blocks are accidentally truncated.
4. Verify that directory paths are accurate.
5. Verify dependency versions against the actual manifests.
6. Verify commands against the existing scripts and configurations.
7. Identify anything that could not be inspected.
8. Identify any information that is unknown rather than guessing.
9. Check that the Markdown document is syntactically readable.
10. Confirm that the archive is genuinely self-contained.

Do not claim completeness if any files were skipped.

## 6. Important Restrictions

- Create ONLY ONE output file: `PROJECT_FULL_DOCUMENTATION.md`.
- Everything must be inside this one Markdown file.
- Do not generate separate documentation files.
- Do not modify existing source code.
- Do not modify project configuration.
- Do not delete or rename anything.
- Do not introduce new dependencies.
- Do not shorten the documentation.
- Do not omit code because it is lengthy.
- Do not invent missing information.
- Do not overwrite the original project files.

If the project is extremely large, use a systematic process to append documentation in sections until the entire archive is complete. Never silently stop halfway.

## 7. Final Verification Report

At the end of the Markdown file, include an archive verification report containing:

- Total directories inspected.
- Total files discovered.
- Total text files inspected.
- Total source code files archived.
- Total configuration files archived.
- Total binary files catalogued.
- Total files excluded and reasons.
- Any files that could not be read.
- Any sensitive information redacted.
- Whether all source code was included in full.
- Whether the archive is self-contained.
- Any remaining limitations.

## FINAL REQUIREMENT

The deliverable must be:

`PROJECT_FULL_DOCUMENTATION.md`

One enormous, comprehensive Markdown document containing the complete project overview, architecture, technical explanations, configurations, raw data, full source code, commands, workflows, and future development handoff.

**Think of this as creating a complete offline brain/backup of the project for another AI agent.**

Another AI should be able to read ONLY this Markdown file and understand practically everything about the project, including its implementation details, without needing the original conversation.

Start inspecting the project now. Do not ask for confirmation. Continue until the documentation and verification are complete.
