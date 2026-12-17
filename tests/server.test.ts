import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { getExpressApp } from '../server.ts';
import {
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getSessionEntry,
  isAllowedRequestOrigin,
  saveSessionEntry,
} from '../server/oauthHelpers.ts';

describe('Express API', () => {
  it('reports application health', async () => {
    const app = await getExpressApp();
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, dbReady: true });
    expect(response.body.timestamp).toEqual(expect.any(String));
    expect(response.headers['x-request-id']).toEqual(expect.any(String));
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  }, 10_000);

  it('returns JSON for unknown API routes', async () => {
    const app = await getExpressApp();
    const response = await request(app).get('/api/not-a-real-route');

    expect(response.status).toBe(404);
  });

  it('rejects malformed financial and CRM input at the API boundary', async () => {
    const app = await getExpressApp();
    const trade = await request(app)
      .post('/api/trade')
      .send({ side: 'buy', symbol: 'BTC', quantity: '0.5', unitPrice: 100 });
    const lead = await request(app)
      .post('/api/leads')
      .send({ name: 'Ada', email: 'not-an-email', id: 1 });

    expect(trade.status).toBe(400);
    expect(trade.body.error).toMatch(/quantity/i);
    expect(lead.status).toBe(400);
    expect(lead.body.error).toMatch(/email/i);
  });
});

describe('OAuth helpers', () => {
  it('consumes a matching OAuth state once', () => {
    const state = createOAuthState('https://example.com/dashboard');

    expect(consumeOAuthState(state.state, state.nonce)).toEqual({
      valid: true,
      redirectUri: 'https://example.com/dashboard',
    });
    expect(consumeOAuthState(state.state, state.nonce).valid).toBe(false);
  });

  it('stores and deletes a session', () => {
    saveSessionEntry('test-session', 'token', {
      email: 'test@example.com',
      name: 'Test User',
      picture: undefined,
    });

    expect(getSessionEntry('test-session')?.accessToken).toBe('token');
    deleteSessionToken('test-session');
    expect(getSessionEntry('test-session')).toBeNull();
  });

  it('rejects an origin that does not match APP_URL', () => {
    expect(isAllowedRequestOrigin('https://attacker.example')).toBe(false);
  });
});
