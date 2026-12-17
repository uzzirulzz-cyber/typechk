# Contributing

## Setup

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Do not commit `.env`, credentials, downloaded secret exports, or provider data.

## Development checks

Run these before every pull request:

```powershell
npm test
npm run lint
npm run test:coverage
npm run build
npm run audit:dependencies
```

## Change expectations

- Keep changes focused and describe the behavioral reason for the change.
- Add or update tests for route behavior and security boundaries.
- Mock external APIs; tests must not require live credentials.
- Keep the configured per-module coverage thresholds passing when changing database or request-validation behavior.
- Preserve existing API response shapes unless the change explicitly defines a migration.
- Use structured JSON logs and request IDs for server diagnostics.
- Avoid adding secrets to `wrangler.toml`, workflow YAML, screenshots, or source comments.

For a reproducible production-like local run, copy `.env.example` to `.env` and use `docker compose up --build`.

## Pull requests

A pull request should include:

1. A short problem statement and implementation summary.
2. Test evidence.
3. Any environment or migration requirements.
4. Security and rollback considerations for provider or credential changes.
