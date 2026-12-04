# TASK: Perform an Exhaustive Docker and Container Infrastructure Analysis

Analyze all container-related files in the current project.

Create `DOCKER_DEEP_ANALYSIS.md`.

## Inspect

- Dockerfiles.
- Docker Compose files.
- Entrypoint scripts.
- Startup scripts.
- Shutdown scripts.
- Health checks.
- Volumes.
- Bind mounts.
- Networks.
- Environment variables.
- Build arguments.
- Image layers.
- Base images.
- Container users.
- Permissions.
- Resource limits.
- Logging.
- Restart policies.
- Port mappings.
- Persistent storage.

## Document

For every container:

- Name.
- Image.
- Build context.
- Startup command.
- Entrypoint.
- Exposed ports.
- Mounted volumes.
- Environment configuration.
- Dependencies.
- Network relationships.
- Health-check configuration.
- Restart behavior.

## Troubleshooting

Document common failure scenarios, diagnostic commands and recovery procedures based on the actual configuration.

Include complete copy-pasteable commands.

Identify image-size and startup-time optimization opportunities.

Do not change container configurations or execute destructive Docker operations.

Create only `DOCKER_DEEP_ANALYSIS.md`.
