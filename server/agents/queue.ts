/**
 * Agent Task Queue - Persistent task queue with priority, retries, and dependency resolution.
 * Uses MongoDB for persistence when available, in-memory fallback otherwise.
 */

import type { AgentTask, AgentTaskEvent, AgentId } from './types.ts';
import { isMongoConfigured, getDb } from '../mongo.ts';

const MEMORY_QUEUE: AgentTask[] = [];
const MEMORY_EVENTS: AgentTaskEvent[] = [];
const MAX_MEMORY_EVENTS = 10000;

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function getTasksCollection() {
  if (!isMongoConfigured()) return null;
  const db = await getDb();
  if (!db) return null;
  return db.collection<AgentTask>('agent_tasks');
}

async function getEventsCollection() {
  if (!isMongoConfigured()) return null;
  const db = await getDb();
  if (!db) return null;
  return db.collection<AgentTaskEvent>('agent_task_events');
}

export async function enqueueTask(
  agentId: AgentId,
  type: string,
  payload: Record<string, unknown>,
  options: {
    priority?: number;
    maxRetries?: number;
    dependsOn?: string[];
  } = {}
): Promise<string> {
  const task: AgentTask = {
    id: generateId('task'),
    agentId,
    type,
    payload,
    priority: options.priority ?? 5,
    status: 'pending',
    createdAt: new Date().toISOString(),
    retryCount: 0,
    maxRetries: options.maxRetries ?? 3,
    dependsOn: options.dependsOn,
  };

  const coll = await getTasksCollection();
  if (coll) {
    await coll.insertOne(task);
  } else {
    MEMORY_QUEUE.push(task);
    MEMORY_QUEUE.sort((a, b) => b.priority - a.priority);
  }

  await recordTaskEvent(task.id, agentId, 'created', { type, priority: task.priority });
  return task.id;
}

export async function dequeueTask(agentId: AgentId): Promise<AgentTask | null> {
  const coll = await getTasksCollection();
  if (coll) {
    // Find highest priority pending task with resolved dependencies
    const tasks = await coll
      .find({ agentId, status: 'pending' })
      .sort({ priority: -1, createdAt: 1 })
      .limit(50)
      .toArray();

    for (const task of tasks) {
      if (await areDependenciesResolved(task.dependsOn ?? [])) {
        await coll.updateOne(
          { id: task.id },
          { $set: { status: 'running', startedAt: new Date().toISOString() } }
        );
        await recordTaskEvent(task.id, agentId, 'started', {});
        return task;
      }
    }
    return null;
  } else {
    // In-memory fallback
    const idx = MEMORY_QUEUE.findIndex(t => t.agentId === agentId && t.status === 'pending' && areDependenciesResolvedSync(t.dependsOn ?? []));
    if (idx === -1) return null;
    const task = MEMORY_QUEUE[idx];
    task.status = 'running';
    task.startedAt = new Date().toISOString();
    await recordTaskEvent(task.id, agentId, 'started', {});
    return task;
  }
}

async function areDependenciesResolved(dependsOn: string[]): Promise<boolean> {
  if (!dependsOn || dependsOn.length === 0) return true;
  const coll = await getTasksCollection();
  if (!coll) return areDependenciesResolvedSync(dependsOn);
  const tasks = await coll.find({ id: { $in: dependsOn } }).toArray();
  return tasks.every(t => t.status === 'completed');
}

function areDependenciesResolvedSync(dependsOn: string[]): boolean {
  if (!dependsOn || dependsOn.length === 0) return true;
  return dependsOn.every(id => MEMORY_QUEUE.some(t => t.id === id && t.status === 'completed'));
}

export async function completeTask(taskId: string, agentId: AgentId, result?: unknown): Promise<void> {
  const coll = await getTasksCollection();
  if (coll) {
    await coll.updateOne(
      { id: taskId },
      { $set: { status: 'completed', completedAt: new Date().toISOString(), result } }
    );
  } else {
    const task = MEMORY_QUEUE.find(t => t.id === taskId);
    if (task) {
      task.status = 'completed';
      task.completedAt = new Date().toISOString();
      task.result = result;
    }
  }
  await recordTaskEvent(taskId, agentId, 'completed', { result });
}

export async function failTask(taskId: string, agentId: AgentId, error: string): Promise<void> {
  const coll = await getTasksCollection();
  if (coll) {
    const task = await coll.findOne({ id: taskId });
    if (!task) return;
    const retryCount = (task.retryCount ?? 0) + 1;
    if (retryCount >= (task.maxRetries ?? 3)) {
      await coll.updateOne(
        { id: taskId },
        { $set: { status: 'failed', completedAt: new Date().toISOString(), error, retryCount } }
      );
      await recordTaskEvent(taskId, agentId, 'failed', { error, retryCount });
    } else {
      await coll.updateOne(
        { id: taskId },
        { $set: { status: 'pending', retryCount, error } }
      );
      await recordTaskEvent(taskId, agentId, 'retry', { error, retryCount });
    }
  } else {
    const task = MEMORY_QUEUE.find(t => t.id === taskId);
    if (!task) return;
    const retryCount = (task.retryCount ?? 0) + 1;
    if (retryCount >= (task.maxRetries ?? 3)) {
      task.status = 'failed';
      task.completedAt = new Date().toISOString();
      task.error = error;
      task.retryCount = retryCount;
      await recordTaskEvent(taskId, agentId, 'failed', { error, retryCount });
    } else {
      task.status = 'pending';
      task.retryCount = retryCount;
      task.error = error;
      await recordTaskEvent(taskId, agentId, 'retry', { error, retryCount });
    }
  }
}

export async function cancelTask(taskId: string, agentId: AgentId): Promise<void> {
  const coll = await getTasksCollection();
  if (coll) {
    await coll.updateOne(
      { id: taskId },
      { $set: { status: 'cancelled', completedAt: new Date().toISOString() } }
    );
  } else {
    const task = MEMORY_QUEUE.find(t => t.id === taskId);
    if (task) {
      task.status = 'cancelled';
      task.completedAt = new Date().toISOString();
    }
  }
  await recordTaskEvent(taskId, agentId, 'cancelled', {});
}

export async function getTask(taskId: string): Promise<AgentTask | null> {
  const coll = await getTasksCollection();
  if (coll) {
    return coll.findOne({ id: taskId });
  }
  return MEMORY_QUEUE.find(t => t.id === taskId) ?? null;
}

export async function getAgentTasks(agentId: AgentId, status?: AgentTask['status'], limit = 100): Promise<AgentTask[]> {
  const coll = await getTasksCollection();
  if (coll) {
    const query: Record<string, unknown> = { agentId };
    if (status) query.status = status;
    return coll.find(query).sort({ createdAt: -1 }).limit(limit).toArray();
  }
  let tasks = MEMORY_QUEUE.filter(t => t.agentId === agentId);
  if (status) tasks = tasks.filter(t => t.status === status);
  return tasks.slice(-limit).reverse();
}

async function recordTaskEvent(
  taskId: string,
  agentId: AgentId,
  type: AgentTaskEvent['type'],
  details?: Record<string, unknown>
): Promise<void> {
  const event: AgentTaskEvent = {
    id: generateId('evt'),
    taskId,
    agentId,
    type,
    timestamp: new Date().toISOString(),
    details,
  };

  const coll = await getEventsCollection();
  if (coll) {
    await coll.insertOne(event);
  } else {
    MEMORY_EVENTS.push(event);
    if (MEMORY_EVENTS.length > MAX_MEMORY_EVENTS) {
      MEMORY_EVENTS.splice(0, MEMORY_EVENTS.length - MAX_MEMORY_EVENTS);
    }
  }
}

export async function getTaskEvents(taskId: string, limit = 50): Promise<AgentTaskEvent[]> {
  const coll = await getEventsCollection();
  if (coll) {
    return coll.find({ taskId }).sort({ timestamp: -1 }).limit(limit).toArray();
  }
  return MEMORY_EVENTS.filter(e => e.taskId === taskId).slice(-limit).reverse();
}

export async function getAgentTaskEvents(agentId: AgentId, limit = 100): Promise<AgentTaskEvent[]> {
  const coll = await getEventsCollection();
  if (coll) {
    return coll.find({ agentId }).sort({ timestamp: -1 }).limit(limit).toArray();
  }
  return MEMORY_EVENTS.filter(e => e.agentId === agentId).slice(-limit).reverse();
}

export async function getQueueStats(agentId?: AgentId): Promise<Record<AgentTask['status'], number>> {
  const coll = await getTasksCollection();
  const stats: Record<AgentTask['status'], number> = {
    pending: 0,
    running: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
  };

  if (coll) {
    const query = agentId ? { agentId } : {};
    const cursor = coll.find(query);
    for await (const task of cursor) {
      stats[task.status]++;
    }
  } else {
    let tasks = MEMORY_QUEUE;
    if (agentId) tasks = tasks.filter(t => t.agentId === agentId);
    for (const task of tasks) {
      stats[task.status]++;
    }
  }
  return stats;
}
