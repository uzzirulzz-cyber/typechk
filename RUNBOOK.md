# Operations Runbook

## Secret rotation

1. Create replacement credentials in the provider dashboard.
2. Add secrets to the deployment platform or Cloudflare Workers secret store.
3. Deploy the application with the new secret set.
4. Verify health and one provider read operation.
5. Revoke the old credential and remove local exports.

Never paste credentials into source, CI YAML, screenshots, logs, or support tickets.

## Cloudflare secrets

```powershell
npx wrangler secret put CLOUDFLARE_API_TOKEN
npx wrangler secret put CLOUDFLARE_R2_ACCESS_KEY_ID
npx wrangler secret put CLOUDFLARE_R2_SECRET_ACCESS_KEY
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put META_ACCESS_TOKEN
npx wrangler secret put POLAR_ACCESS_TOKEN
npx wrangler secret put QATOM_API_KEY
npx wrangler secret put QATOM_FULFILMENT_TOKEN
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
```

## Health and verification

- Application: `GET /api/health`
- Authentication: `GET /api/auth/status`
- Cloudflare: `GET /api/cloudflare/overview`
- GCP: `GET /api/gcp/overview`
- Meta: `GET /api/meta/overview`
- Polar: `GET /api/polar/overview`
- Storefront: `GET /api/storefront/overview`
- Qatom: `GET /api/qatom/overview`

Every response should include an `x-request-id` header. Include that value when investigating failures.

## Deployment rollback

1. Stop accepting deployments and preserve the failing request ID and logs.
2. Confirm whether the failure is configuration, dependency, migration, or application code.
3. Restore the previous Cloudflare deployment or remove the latest application revision.
4. Restore the previous D1 migration only as a database-reviewed last resort.
5. Verify health and critical read operations before reopening traffic.

## Dependency incidents

- Run `npm ci` to reproduce dependency state from `package-lock.json`.
- Run `npm run audit:dependencies` to identify production vulnerabilities.
- Upgrade the affected package and run tests, typecheck, build, and a provider smoke test.
- Record the incident and follow-up in `CHANGELOG.md`.

## Monitoring

For production, configure Cloudflare logs or an external log service for structured JSON output. Add alerts for 5xx percentage, rate-limit spikes, OAuth failures, D1/D1 migration errors, and external provider outages.
