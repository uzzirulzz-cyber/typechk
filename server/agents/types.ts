/**
 * Agent Orchestration Core Types
 * Defines the five autonomous AI sales agents, their capabilities, and the global state machine.
 */

import type { Lead as CoreLead } from '../src/types.ts';

export type Lead = CoreLead;

export type AgentId = 
  | 'agent-01-intelligence'   // Global Business Intelligence & Prospecting
  | 'agent-02-development'    // Business Development & Customer Acquisition
  | 'agent-03-quotation'      // Quotation & Commercial Proposal Specialist
  | 'agent-04-negotiation'    // Sales Negotiation & Revenue Closing
  | 'agent-05-fulfillment';   // Customer Success, Project Fulfillment & Handover

export type AgentName =
  | 'Global Business Intelligence & Prospecting'
  | 'Business Development & Customer Acquisition'
  | 'Quotation & Commercial Proposal Specialist'
  | 'Sales Negotiation & Revenue Closing'
  | 'Customer Success, Project Fulfillment & Handover';

export const AGENT_CONFIG: Record<AgentId, { name: AgentName; dailyTargetUsd: number; description: string }> = {
  'agent-01-intelligence': {
    name: 'Global Business Intelligence & Prospecting',
    dailyTargetUsd: 1000,
    description: 'Find qualified global business opportunities using public directories, company websites, and approved data providers.'
  },
  'agent-02-development': {
    name: 'Business Development & Customer Acquisition',
    dailyTargetUsd: 1000,
    description: 'Convert qualified prospects into active sales opportunities through personalized conversations and discovery.'
  },
  'agent-03-quotation': {
    name: 'Quotation & Commercial Proposal Specialist',
    dailyTargetUsd: 1000,
    description: 'Generate professional commercial proposals and quotations with accurate pricing, scope, and delivery terms.'
  },
  'agent-04-negotiation': {
    name: 'Sales Negotiation & Revenue Closing',
    dailyTargetUsd: 1000,
    description: 'Convert approved opportunities into verified paid orders through negotiation and payment processing.'
  },
  'agent-05-fulfillment': {
    name: 'Customer Success, Project Fulfillment & Handover',
    dailyTargetUsd: 1000,
    description: 'Ensure confirmed sales progress into successful fulfillment, delivery, and customer acceptance.'
  }
};

export type PipelineStage =
  | 'DISCOVERED'
  | 'QUALIFIED'
  | 'CONTACTED'
  | 'ENGAGED'
  | 'REQUIREMENTS_COLLECTED'
  | 'QUOTATION_GENERATED'
  | 'QUOTATION_SUBMITTED'
  | 'NEGOTIATION'
  | 'APPROVED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_VERIFIED'
  | 'ORDER_CONFIRMED'
  | 'FULFILLMENT'
  | 'PROJECT_DELIVERED'
  | 'CUSTOMER_ACCEPTED'
  | 'CLOSED_WON'
  // Terminal/alternative states
  | 'CLOSED_LOST'
  | 'DISQUALIFIED'
  | 'ON_HOLD'
  | 'REFUND_REQUESTED'
  | 'CANCELLED'
  | 'ESCALATED';

export const PIPELINE_TRANSITIONS: Record<PipelineStage, PipelineStage[]> = {
  'DISCOVERED': ['QUALIFIED', 'DISQUALIFIED'],
  'QUALIFIED': ['CONTACTED', 'DISQUALIFIED', 'ON_HOLD'],
  'CONTACTED': ['ENGAGED', 'DISQUALIFIED', 'ON_HOLD'],
  'ENGAGED': ['REQUIREMENTS_COLLECTED', 'DISQUALIFIED', 'ON_HOLD'],
  'REQUIREMENTS_COLLECTED': ['QUOTATION_GENERATED', 'DISQUALIFIED', 'ON_HOLD'],
  'QUOTATION_GENERATED': ['QUOTATION_SUBMITTED', 'ON_HOLD'],
  'QUOTATION_SUBMITTED': ['NEGOTIATION', 'APPROVED', 'CLOSED_LOST', 'ON_HOLD'],
  'NEGOTIATION': ['APPROVED', 'CLOSED_LOST', 'ON_HOLD'],
  'APPROVED': ['PAYMENT_PENDING', 'CLOSED_LOST', 'ON_HOLD'],
  'PAYMENT_PENDING': ['PAYMENT_VERIFIED', 'CANCELLED', 'ON_HOLD'],
  'PAYMENT_VERIFIED': ['ORDER_CONFIRMED', 'REFUND_REQUESTED', 'ON_HOLD'],
  'ORDER_CONFIRMED': ['FULFILLMENT', 'CANCELLED', 'ON_HOLD'],
  'FULFILLMENT': ['PROJECT_DELIVERED', 'ESCALATED', 'ON_HOLD'],
  'PROJECT_DELIVERED': ['CUSTOMER_ACCEPTED', 'ESCALATED', 'ON_HOLD'],
  'CUSTOMER_ACCEPTED': ['CLOSED_WON', 'REFUND_REQUESTED'],
  'CLOSED_WON': [],
  'CLOSED_LOST': [],
  'DISQUALIFIED': [],
  'ON_HOLD': ['QUALIFIED', 'ENGAGED', 'REQUIREMENTS_COLLECTED', 'QUOTATION_SUBMITTED', 'NEGOTIATION', 'APPROVED', 'PAYMENT_PENDING', 'ORDER_CONFIRMED', 'FULFILLMENT', 'CANCELLED'],
  'REFUND_REQUESTED': ['CLOSED_LOST', 'CLOSED_WON'],
  'CANCELLED': [],
  'ESCALATED': ['ON_HOLD', 'CLOSED_LOST', 'CLOSED_WON'],
};

export function canTransition(from: PipelineStage, to: PipelineStage): boolean {
  return PIPELINE_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface AgentMemoryRecord {
  id: string;
  agentId: AgentId;
  key: string;
  value: unknown;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  tags?: string[];
}

export interface AgentTask {
  id: string;
  agentId: AgentId;
  type: string;
  payload: Record<string, unknown>;
  priority: number;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
  retryCount: number;
  maxRetries: number;
  dependsOn?: string[];
  result?: unknown;
}

export interface AgentTaskEvent {
  id: string;
  taskId: string;
  agentId: AgentId;
  type: 'created' | 'started' | 'completed' | 'failed' | 'retry' | 'cancelled';
  timestamp: string;
  details?: Record<string, unknown>;
}

export interface AgentHeartbeat {
  agentId: AgentId;
  timestamp: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  currentTaskId?: string;
  tasksCompleted: number;
  tasksFailed: number;
  memoryUsageMb: number;
  cpuUsagePct: number;
  lastError?: string;
}

export interface AgentSession {
  id: string;
  agentId: AgentId;
  startedAt: string;
  endedAt?: string;
  status: 'running' | 'stopped' | 'crashed';
  tasksProcessed: number;
  revenueGenerated: number;
  leadsProcessed: number;
}

export interface AgentPerformance {
  agentId: AgentId;
  date: string;
  revenueUsd: number;
  targetUsd: number;
  leadsDiscovered: number;
  leadsQualified: number;
  opportunitiesCreated: number;
  quotationsGenerated: number;
  dealsClosed: number;
  projectsDelivered: number;
  avgResponseTimeMs: number;
  errorRate: number;
  uptimePct: number;
}

export interface AgentCapability {
  name: string;
  description: string;
  requiredTools: string[];
  requiredModels: string[];
  maxConcurrency: number;
}

export const AGENT_CAPABILITIES: Record<AgentId, AgentCapability[]> = {
  'agent-01-intelligence': [
    { name: 'global-prospecting', description: 'Discover businesses worldwide using public directories and approved data sources', requiredTools: ['web-search', 'company-enrichment'], requiredModels: ['business-intelligence'], maxConcurrency: 10 },
    { name: 'lead-scoring', description: 'Calculate potential customer value and prioritize leads', requiredTools: ['scoring-engine'], requiredModels: ['lead-qualification'], maxConcurrency: 20 },
    { name: 'outreach-initiation', description: 'Initiate compliant, personalized business outreach', requiredTools: ['email', 'whatsapp', 'linkedin'], requiredModels: ['outreach-copywriting'], maxConcurrency: 5 },
  ],
  'agent-02-development': [
    { name: 'discovery-conversations', description: 'Conduct structured discovery conversations with prospects', requiredTools: ['chat', 'crm'], requiredModels: ['sales-discovery'], maxConcurrency: 8 },
    { name: 'value-proposition', description: 'Present relevant products/services and explain commercial value', requiredTools: ['catalog', 'pricing'], requiredModels: ['value-selling'], maxConcurrency: 10 },
    { name: 'meeting-scheduling', description: 'Schedule meetings and demonstrations', requiredTools: ['calendar', 'crm'], requiredModels: [], maxConcurrency: 5 },
  ],
  'agent-03-quotation': [
    { name: 'requirement-analysis', description: 'Analyze customer requirements and identify correct products/services', requiredTools: ['catalog', 'pricing'], requiredModels: ['solution-architecture'], maxConcurrency: 5 },
    { name: 'quotation-generation', description: 'Generate professional quotations with itemized pricing', requiredTools: ['quotation-engine', 'pricing'], requiredModels: ['proposal-writing'], maxConcurrency: 8 },
    { name: 'proposal-customization', description: 'Create customized business proposals and scopes of work', requiredTools: ['document-generation'], requiredModels: ['proposal-writing'], maxConcurrency: 5 },
  ],
  'agent-04-negotiation': [
    { name: 'objection-handling', description: 'Understand and address customer objections', requiredTools: ['chat', 'crm'], requiredModels: ['negotiation'], maxConcurrency: 5 },
    { name: 'payment-processing', description: 'Generate secure payment links and verify payments', requiredTools: ['payment-gateway', 'webhooks'], requiredModels: [], maxConcurrency: 3 },
    { name: 'deal-closing', description: 'Guide customers through checkout and convert to confirmed orders', requiredTools: ['crm', 'contracts'], requiredModels: ['closing-techniques'], maxConcurrency: 5 },
  ],
  'agent-05-fulfillment': [
    { name: 'project-coordination', description: 'Create project records, tasks, and coordinate delivery teams', requiredTools: ['project-management', 'crm'], requiredModels: ['project-planning'], maxConcurrency: 5 },
    { name: 'delivery-tracking', description: 'Track milestones, monitor progress, communicate status', requiredTools: ['project-management', 'chat'], requiredModels: [], maxConcurrency: 10 },
    { name: 'customer-acceptance', description: 'Obtain acceptance, close projects, record satisfaction', requiredTools: ['crm', 'esignature'], requiredModels: ['customer-success'], maxConcurrency: 5 },
  ],
};

export interface OrchestrationConfig {
  maxConcurrentTasks: number;
  taskTimeoutMs: number;
  heartbeatIntervalMs: number;
  memoryRetentionDays: number;
  autoRecoveryEnabled: boolean;
  escalationThreshold: number;
}

export const DEFAULT_ORCHESTRATION_CONFIG: OrchestrationConfig = {
  maxConcurrentTasks: 50,
  taskTimeoutMs: 300000,
  heartbeatIntervalMs: 30000,
  memoryRetentionDays: 90,
  autoRecoveryEnabled: true,
  escalationThreshold: 3,
};
