# TASK: Perform a Comprehensive Security Audit

Inspect the entire current project and create `SECURITY_AUDIT.md`.

Perform a thorough security assessment covering application code, infrastructure, configurations, dependencies and deployment.

## Areas to Inspect

### Authentication and Authorization
- Authentication mechanisms.
- Session management.
- Token handling.
- Password storage.
- Permission checks.
- Role-based access control.
- Privilege escalation possibilities.

### Application Security
- SQL injection.
- Command injection.
- Path traversal.
- SSRF.
- XSS.
- CSRF.
- Insecure deserialization.
- Unsafe file uploads.
- Input validation.
- Output encoding.

### Infrastructure
- Docker security.
- Exposed ports.
- Privileged containers.
- Filesystem permissions.
- Environment variables.
- Network configuration.
- TLS configuration.
- CI/CD secrets.

### Dependencies
- Outdated packages.
- Known vulnerabilities.
- Unmaintained libraries.
- Risky transitive dependencies.

## Finding Format

For every confirmed finding, document:

1. Finding ID.
2. Vulnerability name.
3. Severity: Critical, High, Medium, Low or Informational.
4. Exact affected file and line.
5. Technical explanation.
6. Attack scenario.
7. Potential impact.
8. Reproduction steps where safe.
9. Recommended fix.
10. Verification procedure.

Clearly distinguish confirmed vulnerabilities from theoretical risks.

Never expose actual secrets in the report.

Do not exploit external systems, access unauthorized resources, or perform destructive testing.

## Restrictions

- Do not modify source files.
- Do not install dependencies.
- Do not expose credentials.
- Do not claim a vulnerability without evidence.

Create only `SECURITY_AUDIT.md`.
