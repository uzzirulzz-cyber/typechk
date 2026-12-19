/**
 * Agent Registry - Central registry for all five autonomous agents
 * Handles registration, health monitoring, and agent lifecycle.
 */

import type {
  AgentId,
  AgentHeartbeat,
  AgentSession,
  AgentPerformance,
  AgentCapability,
  OrchestrationConfig,
} from './types.ts';
import { AGENT_CAPABILITIES, DEFAULT_ORCHESTRATION_CONFIG } from './types.ts';

const agentSessions = new Map<AgentId, AgentSession>();
const agentHeartbeats = new Map<AgentId, AgentHeartbeat>();
const agentPerformances = new Map<string, AgentPerformance>(); // key: `${agentId}-${date}`

export function registerAgent(agentId: AgentId): AgentSession {
  const session: AgentSession = {
    id: `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    agentId,
    startedAt: new Date().toISOString(),
    status: 'running',
    tasksProcessed: 0,
    revenueGenerated: 0,
    leadsProcessed: 0,
  };
  agentSessions.set(agentId, session);
  return session;
}

export function unregisterAgent(agentId: AgentId): void {
  const session = agentSessions.get(agentId);
  if (session) {
    session.endedAt = new Date().toISOString();
    session.status = 'stopped';
  }
}

export function getAgentSession(agentId: AgentId): AgentSession | undefined {
  return agentSessions.get(agentId);
}

export function getAllAgentSessions(): AgentSession[] {
  return Array.from(agentSessions.values());
}

export function updateAgentHeartbeat(heartbeat: AgentHeartbeat): void {
  agentHeartbeats.set(heartbeat.agentId, heartbeat);
}

export function getAgentHeartbeat(agentId: AgentId): AgentHeartbeat | undefined {
  return agentHeartbeats.get(agentId);
}

export function getAllAgentHeartbeats(): AgentHeartbeat[] {
  return Array.from(agentHeartbeats.values());
}

export function recordAgentPerformance(performance: AgentPerformance): void {
  const key = `${performance.agentId}-${performance.date}`;
  agentPerformances.set(key, performance);
}

export function getAgentPerformance(agentId: AgentId, date: string): AgentPerformance | undefined {
  return agentPerformances.get(`${agentId}-${date}`);
}

export function getAgentPerformanceHistory(agentId: AgentId, days = 30): AgentPerformance[] {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const results: AgentPerformance[] = [];
  for (const [key, perf] of agentPerformances.entries()) {
    if (key.startsWith(`${agentId}-`)) {
      const perfDate = new Date(perf.date);
      if (perfDate >= cutoff) {
        results.push(perf);
      }
    }
  }
  return results.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export function getAgentCapabilities(agentId: AgentId): AgentCapability[] {
  return AGENT_CAPABILITIES[agentId] ?? [];
}

export function isCapabilityAvailable(agentId: AgentId, capabilityName: string): boolean {
  return AGENT_CAPABILITIES[agentId]?.some(c => c.name === capabilityName) ?? false;
}

export function getOrchestrationConfig(): OrchestrationConfig {
  return DEFAULT_ORCHESTRATION_CONFIG;
}

export function getActiveAgentCount(): number {
  let count = 0;
  for (const session of agentSessions.values()) {
    if (session.status === 'running') count++;
  }
  return count;
}

export function getSystemHealth(): { healthy: number; degraded: number; unhealthy: number; total: number } {
  let healthy = 0, degraded = 0, unhealthy = 0;
  for (const hb of agentHeartbeats.values()) {
    if (hb.status === 'healthy') healthy++;
    else if (hb.status === 'degraded') degraded++;
    else unhealthy++;
  }
  return { healthy, degraded, unhealthy, total: healthy + degraded + unhealthy };
}
