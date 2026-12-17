# Changelog

## Unreleased

### Added

- Vitest and Supertest coverage for health and OAuth boundaries.
- GitHub Actions CI for tests, coverage, dependency audit, typechecking, and production build.
- Express security headers, API rate limiting, structured request logging, request IDs, and central JSON error handling.
- Full local setup and environment documentation.

### Changed

- Server imports no longer open a listening socket; only direct local execution starts the Node server.
- Unknown `/api` routes return JSON 404 responses.
- Cloudflare integration declarations now use local structural D1 types.

### Security

- Secrets remain outside source control and must be stored in deployment secret managers.
- Exposed provider credentials must be revoked and rotated before reuse.
