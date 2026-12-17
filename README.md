# PlayBeat Global Ecosystem

A production-oriented full-stack sales, CRM, commerce, automation, wallet, and cloud-operations platform built with React 19, Vite 8, Express 4, Cloudflare Workers, and Cloudflare D1/R2.

## Overview

PlayBeat connects local ecosystem state with external business services and provides dashboards for:

- Lead and CRM management
- WhatsApp and Meta operations
- Campaign and automation controls
- Wallet, payments, trade, and transaction workflows
- Cloudflare DNS, R2, D1, and zone monitoring
- Google Cloud and Google OAuth status
- Polar checkout and product management
- Qatom fulfilment and storefront catalogue search
- Storefront and digital catalogue integrations
- Sales-agent reporting and outreach workflows

The application is usable with demo/local state when provider credentials are absent. Provider-backed features return explicit configuration or connectivity state rather than exposing credentials to the browser.

## Technology stack

| Area | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8 |
| Styling | Tailwind CSS 4 |
| Server | Express 4, Node.js 22 |
| Worker runtime | Cloudflare Workers, D1, R2, Assets |
| Database | JSON-backed local state and Cloudflare D1 |
| Testing | Vitest, Supertest |
| Logging | Pino HTTP |
| Security | Helmet, Express rate limiting |
| CI | GitHub Actions |

## Requirements

- Node.js 22 or later
- npm 10 or later
- Git
- Optional: Cloudflare account, D1 database, R2 bucket, and Worker secrets
- Optional: Provider accounts for Gemini, Google, Meta, Polar, Qatom, GitHub storefront access, and Resend

## Quick start

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:3000`. The development server runs Express and Vite together.

For a production frontend build:

```powershell
npm run build
npm start
```

`npm start` is intended for the Node/Express server. Set `NODE_ENV=production` before starting it so Express serves `dist/` instead of Vite middleware.

To run the production server in Docker, create `.env` as above and run:

```powershell
docker compose up --build -d
docker compose ps
docker compose logs -f app
```

The Compose setup exposes the app on `http://localhost:3000`, checks `/api/health`, and stores local state in a persistent named volume. Provider credentials remain in the host `.env` file and are not copied into the image.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Express/Vite development server |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:coverage` | Generate test coverage |
| `npm run lint` | Run TypeScript checking |
| `npm run build` | Build the production frontend |
| `npm start` | Start the production Express entrypoint |
| `npm run preview` | Preview the Vite bundle |
| `npm run audit:dependencies` | Audit production npm dependencies |
| `npm run clean` | Remove generated build output |

## Project structure

```text
src/                 React application, views, components, types, and API client
server/              Provider integrations, database, OAuth, and sales-agent logic
server.ts            Express app composition and local entrypoint
worker.ts            Cloudflare Worker entrypoint and access gate
migrations/          D1 and database migration files
public/              Static public assets
tests/               Vitest and Supertest coverage
.github/workflows/   GitHub Actions quality gate
wrangler.toml        Cloudflare Worker configuration
```

Key modules:

- `src/lib/api.ts`: typed browser API client
- `server/db.ts`: local ecosystem state and mutations
- `server/cloudflare.ts`: Cloudflare zones, DNS, R2, and ecosystem discovery
- `server/meta.ts`: Meta Graph and WhatsApp Cloud API integration
- `server/gcp.ts`: Google Cloud and OAuth configuration
- `server/polar.ts`: Polar checkout and product integration
- `server/qatom.ts`: Qatom fulfilment and catalogue integration
- `server/storefront.ts`: verified storefront catalog sources
- `server/oauthHelpers.ts`: OAuth state and in-memory session handling
- `server/salesagent.ts`: D1-backed sales-agent routes and reporting

## Configuration

Copy `.env.example` to `.env` and populate only the integrations you use. Never commit `.env`, private keys, access tokens, S3 credentials, or OAuth secrets.

| Variable group | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini AI insights, lead scoring, and draft generation |
| `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth and callback origin |
| `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_CLOUD_PROJECT_ID`, `GOOGLE_CLOUD_API_KEY` | Google OAuth and GCP configuration |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_DOMAIN` | Cloudflare control-plane operations |
| `CLOUDFLARE_R2_*` | R2/S3-compatible object storage |
| `META_ACCESS_TOKEN`, `META_SYSTEM_USER_ID`, `META_WABA_ID`, `META_WA_PHONE_NUMBER_ID` | Meta CAPI and WhatsApp Cloud API |
| `META_BUSINESS_ID`, `META_DATASET_ID`, `META_PIXEL_ID`, `META_PAGE_ID`, `META_IG_ACCOUNT_ID`, `META_CATALOG_ID` | Meta Business and catalog assets |
| `POLAR_ACCESS_TOKEN`, `POLAR_ORGANIZATION_ID` | Polar payment gateway |
| `QATOM_API_KEY`, `QATOM_FULFILMENT_TOKEN`, `QATOM_API_BASE`, `QATOM_MCP_URL` | Qatom API and fulfilment |
| `GITHUB_TOKEN`, `PLAYBEAT_STORE_REPO`, `PLAYBEAT_STORE_BRANCH` | GitHub-backed storefront catalog |
| `ADMIN_TOKEN`, `PLAYBEAT_PIN` | Sales-agent and Worker access controls |
| `RESEND_API_KEY`, `OWNER_EMAIL`, `SENDER_*` | Outreach email delivery and sender identity |
| `PORT`, `NODE_ENV`, `DISABLE_HMR`, `CLOUDFLARE_WORKER` | Local and Worker runtime behavior |

In production, store secrets in the Cloudflare Worker secret store or the Node hosting platform's secret manager. Public identifiers such as account IDs and project IDs are not secrets; private credentials are never included in `wrangler.toml`.

## API boundaries

The server provides health, ecosystem state, CRM, wallet, campaigns, AI, OAuth, cloud, payment, storefront, and fulfilment routes under `/api/`.

Shared behavior includes:

- JSON request limits
- Security headers from Helmet
- API rate limiting
- Structured Pino request logs
- `x-request-id` response correlation
- Central JSON error handling
- Explicit JSON 404 responses for unknown API routes

Provider credentials are validated at the integration boundary before an external request is attempted.

## Testing

Vitest and Supertest test Express routes and OAuth state behavior without live provider credentials.
Coverage gates protect the database and request-validation modules; the full report also shows untested integrations.

```powershell
npm test
npm run test:coverage
```

External provider behavior should be covered through focused mocks or contract fixtures. Tests must not require production secrets or make live payment, messaging, or cloud mutations.

## Continuous integration

GitHub Actions runs independent test/coverage, typecheck, production build, and dependency-audit jobs on pushes and pull requests. A failing check does not block the other jobs from reporting their results. Dependabot checks npm packages and GitHub Actions weekly.

The workflow and dependency-update configuration are in `.github/workflows/ci.yml` and `.github/dependabot.yml`.

## Cloudflare deployment

Review `wrangler.toml`, `worker.ts`, and the D1 migrations before deployment.

```powershell
npm ci
npm run build
npx wrangler secret put CLOUDFLARE_API_TOKEN
npx wrangler secret put CLOUDFLARE_R2_ACCESS_KEY_ID
npx wrangler secret put CLOUDFLARE_R2_SECRET_ACCESS_KEY
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put META_ACCESS_TOKEN
npx wrangler secret put POLAR_ACCESS_TOKEN
npx wrangler secret put QATOM_API_KEY
npx wrangler deploy
```

Apply migrations and validate D1 bindings in the target environment before accepting traffic.

## Security

- Never commit credentials or private export files.
- Treat all webhook, form, OAuth, and API payloads as untrusted.
- Keep provider operations server-side.
- Use constant-time comparisons for bearer tokens and signed values.
- Restrict production access with `PLAYBEAT_PIN`, OAuth, or an identity provider.
- Rotate exposed credentials immediately and revoke old versions.
- Investigate failures using the `x-request-id` request correlation header.

## Operations

See:

- `CONTRIBUTING.md`: development and pull-request requirements
- `CHANGELOG.md`: release history
- `RUNBOOK.md`: secret rotation, deployment, rollback, monitoring, and incident procedures

## License

This project is distributed under the Apache License 2.0. See [LICENSE](./LICENSE) for the full text.
