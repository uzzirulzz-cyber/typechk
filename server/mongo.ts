import { MongoClient, type Db } from 'mongodb';
import type { EcosystemState } from '../src/types.ts';

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB = (process.env.MONGODB_DB || 'playbeat').trim();

let client: MongoClient | null = null;
let db: Db | null = null;

export function isMongoConfigured(): boolean {
  return Boolean(MONGODB_URI);
}

export async function getDb(): Promise<Db | null> {
  if (!MONGODB_URI) return null;
  if (!client) {
    client = new MongoClient(MONGODB_URI);
    await client.connect();
    db = client.db(MONGODB_DB);
  }
  return db;
}

export async function initMongoDb(): Promise<void> {
  const database = await getDb();
  if (!database) return;
  await database.collection('ecosystem_state').createIndex({ id: 1 }, { unique: true });
  await database.collection('leads').createIndex({ id: 1 }, { unique: true });
  await database.collection('transactions').createIndex({ id: 1 }, { unique: true });
  await database.collection('audits').createIndex({ time: -1 });
}

export async function loadMongoState(): Promise<EcosystemState | null> {
  const database = await getDb();
  if (!database) return null;
  await initMongoDb();
  const doc = await database.collection<EcosystemState & { _id: unknown; id: string }>('ecosystem_state').findOne({ id: 'workspace' });
  if (!doc) return null;
  const { _id, ...state } = doc;
  return state as EcosystemState;
}

export async function saveMongoState(state: EcosystemState): Promise<void> {
  const database = await getDb();
  if (!database) return;
  await initMongoDb();
  await database.collection('ecosystem_state').updateOne(
    { id: 'workspace' },
    { $set: { ...state, id: 'workspace', updated_at: new Date() } },
    { upsert: true }
  );
}

export async function closeMongo(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}
