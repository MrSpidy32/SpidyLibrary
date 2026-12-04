# TASK: Perform a Complete Performance Optimization Audit

Analyze the entire project for performance bottlenecks.

Create `PERFORMANCE_AUDIT.md`.

## Inspect

- CPU-intensive operations.
- Memory allocations.
- Memory retention.
- Database queries.
- N+1 queries.
- Network requests.
- API response times.
- File I/O.
- Disk usage.
- Caching.
- Asynchronous processing.
- Threading and multiprocessing.
- Event loops.
- Background tasks.
- Startup time.
- Shutdown time.
- Container resource consumption.

## For Every Finding

Document:

1. Affected component.
2. File and line.
3. Current implementation.
4. Performance problem.
5. Why it happens.
6. Expected impact.
7. Recommended optimization.
8. Possible side effects.
9. Benchmarking approach.
10. Verification criteria.

## Optimization Principles

- Preserve existing functionality.
- Preserve public APIs.
- Avoid unnecessary dependencies.
- Prefer simple solutions.
- Do not optimize without evidence.
- Avoid premature architectural rewrites.

Separate measured bottlenecks from theoretical optimization opportunities.

Create only `PERFORMANCE_AUDIT.md`.
