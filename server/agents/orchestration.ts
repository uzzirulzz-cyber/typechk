/**
 * Orchestration Engine - Central coordinator for all five autonomous AI sales agents.
 * Handles agent lifecycle, task distribution, inter-agent communication, and system health.
 */

import type { AgentId, PipelineStage, OrchestrationConfig } from './types.ts';
import { AGENT_CONFIG, PIPELINE_TRANSITIONS, canTransition } from './types.ts';
import { BaseAgent } from './base.ts';
import { registerAgent, getAllAgentSessions, getAllAgentHeartbeats, getSystemHealth, getAgentPerformanceHistory } from './registry.ts';
import { getQueueStats } from './queue.ts';
import { cleanupExpiredMemory } from './memory.ts';
import { loadDb, saveDb } from '../db.ts';

const agentInstances = new Map<AgentId, BaseAgent>();
let orchestrationRunning = false;
let orchestrationInterval: ReturnType<typeof setInterval> | undefined;
let healthCheckInterval: ReturnType<typeof setInterval> | undefined;
let memoryCleanupInterval: ReturnType<typeof setInterval> | undefined;

export function getAgentInstance(agentId: AgentId): BaseAgent | undefined {
  return agentInstances.get(agentId);
}

export function registerAgentInstance(agent: BaseAgent): void {
  agentInstances.set(agent.agentId, agent);
}

export function getAllAgentInstances(): BaseAgent[] {
  return Array.from(agentInstances.values());
}

export async function startOrchestration(): Promise<void> {
  if (orchestrationRunning) return;
  
  // Start all five agents
  const agents = Array.from(agentInstances.values());
  for (const agent of agents) {
    await agent.start();
  }

  // Start orchestration loop
  orchestrationInterval = setInterval(async () => {
    await orchestrationTick();
  }, 30000);

  // Health check loop
  healthCheckInterval = setInterval(async () => {
    await healthCheck();
  }, 60000);

  // Memory cleanup loop (daily)
  memoryCleanupInterval = setInterval(async () => {
    await cleanupExpiredMemory();
  }, 86400000);

  console.log('[Orchestration] Started - all agents running');
}

export async function stopOrchestration(): Promise<void> {
  if (!orchestrationRunning) return;

  if (orchestrationInterval) clearInterval(orchestrationInterval);
  if (healthCheckInterval) clearInterval(healthCheckInterval);
  if (memoryCleanupInterval) clearInterval(memoryCleanupInterval);

  const agents = Array.from(agentInstances.values());
  for (const agent of agents) {
    await agent.stop();
  }

  console.log('[Orchestration] Stopped - all agents stopped');
}

async function orchestrationTick(): Promise<void> {
  // Check for inter-agent task dependencies and handoffs
  await processPipelineTransitions();
  
  // Rebalance workload if needed
  await rebalanceWorkload();
  
  // Update daily revenue tracking
  await updateDailyRevenueMetrics();
}

async function healthCheck(): Promise<void> {
  const health = getSystemHealth();
  console.log(`[Orchestration] Health: ${health.healthy} healthy, ${health.degraded} degraded, ${health.unhealthy} unhealthy`);
  
  // Auto-recovery for unhealthy agents
  if (health.unhealthy > 0) {
    for (const [agentId, agent] of agentInstances.entries()) {
      const hb = agent.getStats();
      if (hb.lastError && hb.tasksFailed > 5) {
        console.warn(`[Orchestration] Agent ${agentId} unhealthy, attempting recovery...`);
        await attemptAgentRecovery(agentId);
      }
    }
  }
}

async function attemptAgentRecovery(agentId: AgentId): Promise<void> {
  const agent = agentInstances.get(agentId);
  if (!agent) return;
  
  try {
    await agent.stop();
    await new Promise(r => setTimeout(r, 5000));
    await agent.start();
    console.log(`[Orchestration] Agent ${agentId} recovered`);
  } catch (err) {
    console.error(`[Orchestration] Failed to recover ${agentId}:`, err);
  }
}

async function processPipelineTransitions(): Promise<void> {
  // This would check for opportunities that need to move between agents
  // based on pipeline stage changes
  const state = await loadDb();
  
  // Agent 01 -> Agent 02: DISCOVERED -> QUALIFIED
  const discoveredLeads = state.leads.filter(l => l.stage === 'New' && l.score >= 70);
  for (const lead of discoveredLeads) {
    // Agent 01 has qualified this lead, handoff to Agent 02
    await enqueueAgentTask('agent-02-development', 'engage-lead', { leadId: lead.id, source: 'agent-01' });
  }

  // Agent 02 -> Agent 03: ENGAGED -> REQUIREMENTS_COLLECTED
  const engagedLeads = state.leads.filter(l => l.stage === 'Contacted' && l.notes?.includes('requirements:'));
  for (const lead of engagedLeads) {
    await enqueueAgentTask('agent-03-quotation', 'generate-quotation', { leadId: lead.id, source: 'agent-02' });
  }

  // Agent 03 -> Agent 04: QUOTATION_SUBMITTED -> NEGOTIATION
  // Agent 04 -> Agent 05: ORDER_CONFIRMED -> FULFILLMENT
}

async function rebalanceWorkload(): Promise<void> {
  // Check queue depths and redistribute if one agent is overwhelmed
  const stats = await Promise.all(
    Array.from(agentInstances.keys()).map(async (agentId) => ({
      agentId,
      stats: await getQueueStats(agentId),
    }))
  );

  // Find agents with high pending counts
  const overloaded = stats.filter(s => (s.stats.pending ?? 0) > 20);
  const underloaded = stats.filter(s => (s.stats.pending ?? 0) < 5);

  // Could rebalance by moving tasks, but for now just log
  if (overloaded.length > 0) {
    console.warn(`[Orchestration] Overloaded agents:`, overloaded.map(o => o.agentId));
  }
}

async function updateDailyRevenueMetrics(): Promise<void> {
  // Update daily revenue tracking for each agent
  const today = new Date().toISOString().slice(0, 10);
  const state = await loadDb();
  
  // This would aggregate revenue from completed orders
  // For now, placeholder
}

async function enqueueAgentTask(agentId: AgentId, type: string, payload: Record<string, unknown>): Promise<void> {
  const { enqueueTask } = await import('./queue.ts');
  await enqueueTask(agentId, type, payload, { priority: 5 });
}

export function getOrchestrationStatus(): {
  running: boolean;
  agents: Array<{ agentId: AgentId; running: boolean; stats: ReturnType<BaseAgent['getStats']> }>;
  systemHealth: ReturnType<typeof getSystemHealth>;
  queueStats: Record<AgentId, Promise<ReturnType<typeof getQueueStats>>>;
} {
  return {
    running: orchestrationRunning,
    agents: Array.from(agentInstances.entries()).map(([agentId, agent]) => ({
      agentId,
      running: agent.isRunning,
      stats: agent.getStats(),
    })),
    systemHealth: getSystemHealth(),
    queueStats: {} as any, // Would need async resolution
  };
}

export async function getAgentPipelineView(agentId: AgentId): Promise<{
  currentTasks: number;
  pendingTasks: number;
  completedToday: number;
  revenueToday: number;
}> {
  const stats = await getQueueStats(agentId);
  const session = getAgentSession(agentId);
  return {
    currentTasks: stats.running ?? 0,
    pendingTasks: stats.pending ?? 0,
    completedToday: stats.completed ?? 0,
    revenueToday: session?.revenueGenerated ?? 0,
  };
}

function getAgentSession(agentId: AgentId) {
  const { getAgentSession: getSession } = require('./registry.ts');
  return getSession(agentId);
}
