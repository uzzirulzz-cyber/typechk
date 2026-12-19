/**
 * Agent Memory System - Persistent memory for each agent with TTL, tags, and search.
 * Uses MongoDB when available, in-memory fallback otherwise.
 */

import type { AgentMemoryRecord, AgentId } from './types.ts';
import { isMongoConfigured, getDb } from '../mongo.ts';

const MEMORY_STORE = new Map<string, AgentMemoryRecord>();
const MAX_MEMORY_RECORDS = 50000;

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function getMemoryCollection() {
  if (!isMongoConfigured()) return null;
  const db = await getDb();
  if (!db) return null;
  return db.collection<AgentMemoryRecord>('agent_memory');
}

export async function setMemory(
  agentId: AgentId,
  key: string,
  value: unknown,
  options: {
    ttlDays?: number;
    tags?: string[];
  } = {}
): Promise<string> {
  const now = new Date().toISOString();
  const expiresAt = options.ttlDays
    ? new Date(Date.now() + options.ttlDays * 86400000).toISOString()
    : undefined;

  const record: AgentMemoryRecord = {
    id: generateId('mem'),
    agentId,
    key,
    value,
    createdAt: now,
    updatedAt: now,
    expiresAt,
    tags: options.tags,
  };

  const coll = await getMemoryCollection();
  if (coll) {
    await coll.updateOne(
      { agentId, key },
      { $set: record },
      { upsert: true }
    );
  } else {
    const memKey = `${agentId}:${key}`;
    MEMORY_STORE.set(memKey, record);
    if (MEMORY_STORE.size > MAX_MEMORY_RECORDS) {
      const firstKey = MEMORY_STORE.keys().next().value;
      if (firstKey) MEMORY_STORE.delete(firstKey);
    }
  }
  return record.id;
}

export async function getMemory(agentId: AgentId, key: string): Promise<unknown | null> {
  const coll = await getMemoryCollection();
  if (coll) {
    const record = await coll.findOne({ agentId, key });
    if (!record) return null;
    if (record.expiresAt && new Date(record.expiresAt) < new Date()) {
      await coll.deleteOne({ agentId, key });
      return null;
    }
    return record.value;
  }
  const memKey = `${agentId}:${key}`;
  const record = MEMORY_STORE.get(memKey);
  if (!record) return null;
  if (record.expiresAt && new Date(record.expiresAt) < new Date()) {
    MEMORY_STORE.delete(memKey);
    return null;
  }
  return record.value;
}

export async function deleteMemory(agentId: AgentId, key: string): Promise<boolean> {
  const coll = await getMemoryCollection();
  if (coll) {
    const result = await coll.deleteOne({ agentId, key });
    return result.deletedCount > 0;
  }
  const memKey = `${agentId}:${key}`;
  return MEMORY_STORE.delete(memKey);
}

export async function searchMemory(
  agentId: AgentId,
  options: {
    tags?: string[];
    keyPrefix?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<AgentMemoryRecord[]> {
  const { tags, keyPrefix, limit = 100, offset = 0 } = options;
  const coll = await getMemoryCollection();
  if (coll) {
    const query: Record<string, unknown> = { agentId };
    if (tags && tags.length > 0) query.tags = { $in: tags };
    if (keyPrefix) query.key = { $regex: `^${keyPrefix}` };
    return coll.find(query).sort({ updatedAt: -1 }).skip(offset).limit(limit).toArray();
  }
  let records = Array.from(MEMORY_STORE.values()).filter(r => r.agentId === agentId);
  if (tags && tags.length > 0) {
    records = records.filter(r => r.tags?.some(t => tags.includes(t)));
  }
  if (keyPrefix) {
    records = records.filter(r => r.key.startsWith(keyPrefix));
  }
  records.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return records.slice(offset, offset + limit);
}

export async function getAgentMemoryStats(agentId: AgentId): Promise<{ count: number; sizeBytes: number; oldest: string | null; newest: string | null }> {
  const coll = await getMemoryCollection();
  if (coll) {
    const cursor = coll.find({ agentId });
    let count = 0;
    let size = 0;
    let oldest: string | null = null;
    let newest: string | null = null;
    for await (const record of cursor) {
      count++;
      size += JSON.stringify(record).length;
      if (!oldest || record.createdAt < oldest) oldest = record.createdAt;
      if (!newest || record.createdAt > newest) newest = record.createdAt;
    }
    return { count, sizeBytes: size, oldest, newest };
  }
  const records = Array.from(MEMORY_STORE.values()).filter(r => r.agentId === agentId);
  let size = 0;
  let oldest: string | null = null;
  let newest: string | null = null;
  for (const r of records) {
    size += JSON.stringify(r).length;
    if (!oldest || r.createdAt < oldest) oldest = r.createdAt;
    if (!newest || r.createdAt > newest) newest = r.createdAt;
  }
  return { count: records.length, sizeBytes: size, oldest, newest };
}

export async function cleanupExpiredMemory(): Promise<number> {
  const coll = await getMemoryCollection();
  const now = new Date().toISOString();
  if (coll) {
    const result = await coll.deleteMany({ expiresAt: { $lt: now } });
    return result.deletedCount;
  }
  let deleted = 0;
  for (const [key, record] of MEMORY_STORE.entries()) {
    if (record.expiresAt && record.expiresAt < now) {
      MEMORY_STORE.delete(key);
      deleted++;
    }
  }
  return deleted;
}

export async function clearAgentMemory(agentId: AgentId): Promise<number> {
  const coll = await getMemoryCollection();
  if (coll) {
    const result = await coll.deleteMany({ agentId });
    return result.deletedCount;
  }
  let deleted = 0;
  for (const [key, record] of MEMORY_STORE.entries()) {
    if (record.agentId === agentId) {
      MEMORY_STORE.delete(key);
      deleted++;
    }
  }
  return deleted;
}
