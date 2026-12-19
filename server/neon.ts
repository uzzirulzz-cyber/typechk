import { neon } from '@neondatabase/serverless';
import type { EcosystemState } from '../src/types.ts';

const DATABASE_URL = process.env.DATABASE_URL;

let sql: ReturnType<typeof neon> | null = null;
function getSql() {
  if (!DATABASE_URL) return null;
  if (!sql) sql = neon(DATABASE_URL);
  return sql;
}

export function isNeonConfigured(): boolean {
  return Boolean(DATABASE_URL);
}

export async function initNeonDb(): Promise<void> {
  const s = getSql();
  if (!s) return;
  await s`
    CREATE TABLE IF NOT EXISTS ecosystem_state (
      id TEXT PRIMARY KEY,
      state JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
}

export async function loadNeonState(): Promise<EcosystemState | null> {
  const s = getSql();
  if (!s) return null;
  await initNeonDb();
  const rows = (await s`SELECT state FROM ecosystem_state WHERE id = 'workspace' LIMIT 1`) as Array<{ state: EcosystemState }>;
  if (!rows || rows.length === 0) return null;
  return rows[0].state;
}

export async function saveNeonState(state: EcosystemState): Promise<void> {
  const s = getSql();
  if (!s) return;
  await initNeonDb();
  await s`
    INSERT INTO ecosystem_state (id, state, updated_at)
    VALUES ('workspace', ${JSON.stringify(state)}::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()
  `;
}
