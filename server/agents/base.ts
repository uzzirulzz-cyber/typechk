/**
 * Base Agent Class - Abstract base for all five autonomous AI sales agents.
 * Provides common functionality: task processing, memory, heartbeats, NVIDIA inference.
 */

import type {
  AgentId,
  AgentTask,
  AgentHeartbeat,
  AgentCapability,
  OrchestrationConfig,
} from './types.ts';
import { AGENT_CAPABILITIES, DEFAULT_ORCHESTRATION_CONFIG } from './types.ts';
import { registerAgent, unregisterAgent, updateAgentHeartbeat, getAgentSession } from './registry.ts';
import { dequeueTask, completeTask, failTask, getQueueStats } from './queue.ts';
import { setMemory, getMemory, searchMemory } from './memory.ts';
import { callNvidia } from '../ai.ts';

export interface AgentContext {
  agentId: AgentId;
  capabilities: AgentCapability[];
  config: OrchestrationConfig;
}

export abstract class BaseAgent {
  protected context: AgentContext;
  protected running = false;
  protected heartbeatInterval?: ReturnType<typeof setInterval>;
  protected taskLoopInterval?: ReturnType<typeof setInterval>;
  protected tasksCompleted = 0;
  protected tasksFailed = 0;
  protected lastError?: string;

  constructor(agentId: AgentId) {
    this.context = {
      agentId,
      capabilities: AGENT_CAPABILITIES[agentId] ?? [],
      config: DEFAULT_ORCHESTRATION_CONFIG,
    };
  }

  get agentId(): AgentId {
    return this.context.agentId;
  }

  get isRunning(): boolean {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) return;
    registerAgent(this.agentId);
    this.running = true;
    this.startHeartbeat();
    this.startTaskLoop();
    console.log(`[${this.agentId}] Agent started`);
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    if (this.taskLoopInterval) clearInterval(this.taskLoopInterval);
    unregisterAgent(this.agentId);
    console.log(`[${this.agentId}] Agent stopped`);
  }

  protected startHeartbeat(): void {
    this.heartbeatInterval = setInterval(async () => {
      const session = getAgentSession(this.agentId);
      const heartbeat: AgentHeartbeat = {
        agentId: this.agentId,
        timestamp: new Date().toISOString(),
        status: this.lastError ? 'degraded' : 'healthy',
        currentTaskId: undefined,
        tasksCompleted: this.tasksCompleted,
        tasksFailed: this.tasksFailed,
        memoryUsageMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        cpuUsagePct: 0,
        lastError: this.lastError,
      };
      updateAgentHeartbeat(heartbeat);
    }, this.context.config.heartbeatIntervalMs);
  }

  protected startTaskLoop(): void {
    this.taskLoopInterval = setInterval(async () => {
      if (!this.running) return;
      try {
        await this.processNextTask();
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        console.error(`[${this.agentId}] Task loop error:`, this.lastError);
      }
    }, 5000);
  }

  protected async processNextTask(): Promise<void> {
    const task = await dequeueTask(this.agentId);
    if (!task) return;

    const startTime = Date.now();
    try {
      await this.executeTask(task);
      await completeTask(task.id, this.agentId, { durationMs: Date.now() - startTime });
      this.tasksCompleted++;
      this.lastError = undefined;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      await failTask(task.id, this.agentId, errorMsg);
      this.tasksFailed++;
      this.lastError = errorMsg;
    }
  }

  protected abstract executeTask(task: AgentTask): Promise<void>;

  protected async callNvidia(
    messages: { role: 'system' | 'user'; content: string }[],
    options: { maxTokens?: number; reasoningBudget?: number; jsonMode?: boolean } = {}
  ): Promise<{ text?: string; error?: string; statusCode?: number }> {
    return callNvidia(messages, options);
  }

  protected async nvidiaJson(
    systemPrompt: string,
    userPrompt: string,
    schema?: Record<string, unknown>
  ): Promise<Record<string, unknown> | null> {
    const result = await this.callNvidia(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, maxTokens: 8192, reasoningBudget: 4096 }
    );
    if (result.error || !result.text) return null;
    try {
      return JSON.parse(result.text);
    } catch {
      return null;
    }
  }

  // Memory helpers
  async remember(key: string, value: unknown, ttlDays = 30, tags?: string[]): Promise<void> {
    await setMemory(this.agentId, key, value, { ttlDays, tags });
  }

  async recall(key: string): Promise<unknown | null> {
    return getMemory(this.agentId, key);
  }

  async recallByTags(tags: string[], limit = 50): Promise<Record<string, unknown>[]> {
    const results = await searchMemory(this.agentId, { tags, limit });
    return results.map(r => ({ key: r.key, value: r.value, updatedAt: r.updatedAt }));
  }

  // Queue helpers
  async enqueue(type: string, payload: Record<string, unknown>, priority = 5, dependsOn?: string[]): Promise<string> {
    const { enqueueTask } = await import('./queue.ts');
    return enqueueTask(this.agentId, type, payload, { priority, dependsOn });
  }

  async getQueueStats() {
    return getQueueStats(this.agentId);
  }

  getStats() {
    const session = getAgentSession(this.agentId);
    return {
      agentId: this.agentId,
      running: this.running,
      tasksCompleted: this.tasksCompleted,
      tasksFailed: this.tasksFailed,
      lastError: this.lastError,
      session: session ? {
        id: session.id,
        startedAt: session.startedAt,
        tasksProcessed: session.tasksProcessed,
        revenueGenerated: session.revenueGenerated,
        leadsProcessed: session.leadsProcessed,
      } : null,
    };
  }
}
