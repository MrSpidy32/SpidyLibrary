# TASK: Prepare a Complete AI Developer Handoff

Analyze the current project and create `AI_AGENT_HANDOFF.md`.

The document must allow a completely new AI agent to continue development without requiring the original developer or previous conversation.

## Include

### Project Understanding
- What the project does.
- Why it exists.
- Main functionality.
- Current state.

### Technical Knowledge
- Architecture.
- Important modules.
- Dependencies.
- APIs.
- Database.
- Configuration.
- Runtime environment.

### Development Instructions
- How to install.
- How to configure.
- How to run.
- How to test.
- How to debug.
- How to deploy.

### Development Rules
- Coding conventions.
- Naming conventions.
- Architectural constraints.
- Important dependencies.
- Compatibility requirements.
- Existing implementation decisions.

### Current Progress
- Completed features.
- Incomplete features.
- Known bugs.
- Outstanding tasks.
- Current blockers.

### Continuation Instructions

Explain exactly what a new AI agent should inspect before modifying the project.

Explain which files are critical and what dependencies must be considered before changing them.

Include a prioritized next-task list.

### AI Behavior Requirements

The next AI agent must:
- Inspect existing implementation before changing anything.
- Avoid rewriting working components unnecessarily.
- Preserve backward compatibility.
- Avoid introducing unnecessary dependencies.
- Test every meaningful modification.
- Update documentation when implementation changes.
- Never assume that an undocumented feature does not exist.

Create only `AI_AGENT_HANDOFF.md`.
