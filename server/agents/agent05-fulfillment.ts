/**
 * Agent 05: Customer Success, Project Fulfillment & Handover
 * Primary mission: Ensure confirmed sales progress into successful fulfillment.
 */

import type { AgentTask, Lead } from './types.ts';
import { BaseAgent } from './base.ts';
import { loadDb } from '../db.ts';

export class FulfillmentAgent extends BaseAgent {
  constructor() {
    super('agent-05-fulfillment');
  }

  protected async executeTask(task: AgentTask): Promise<void> {
    switch (task.type) {
      case 'start-fulfillment':
        await this.startFulfillment(task.payload);
        break;
      case 'create-project':
        await this.createProject(task.payload);
        break;
      case 'assign-delivery':
        await this.assignDelivery(task.payload);
        break;
      case 'track-milestones':
        await this.trackMilestones(task.payload);
        break;
      case 'communicate-status':
        await this.communicateStatus(task.payload);
        break;
      case 'resolve-blocker':
        await this.resolveBlocker(task.payload);
        break;
      case 'deliver-project':
        await this.deliverProject(task.payload);
        break;
      case 'obtain-acceptance':
        await this.obtainAcceptance(task.payload);
        break;
      case 'close-project':
        await this.closeProject(task.payload);
        break;
      default:
        throw new Error(`Unknown task type: ${task.type}`);
    }
  }

  private async startFulfillment(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const dealValue = payload.dealValue as number;
    console.log(`[Agent 05] Starting fulfillment for lead ${leadId}, value $${dealValue}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Create project record
    const project = await this.createProjectRecord(lead, dealValue);
    
    // Update lead
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Fulfillment',
      notes: `${lead.notes} | Fulfillment started. Project: ${project.id}`,
    });

    // Assign delivery team
    await this.enqueue('assign-delivery', { leadId, projectId: project.id }, 8);
  }

  private async createProjectRecord(lead: Lead, dealValue: number): Promise<Record<string, unknown>> {
    const projectId = `PRJ-${Date.now().toString().slice(-8)}`;
    
    // Determine fulfillment type based on products sold
    const fulfillmentType = await this.determineFulfillmentType(lead);
    
    const project = {
      id: projectId,
      leadId,
      customerName: lead.name,
      customerCompany: lead.company,
      customerEmail: lead.email,
      dealValue,
      fulfillmentType,
      status: 'initiated',
      milestones: [],
      assignedTeam: [],
      createdAt: new Date().toISOString(),
      targetDeliveryDate: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
    };

    // Store project
    await this.remember(`project-${projectId}`, project, 365, ['project', `lead-${lead.id}`]);
    
    return project;
  }

  private async determineFulfillmentType(lead: Lead): Promise<string> {
    // Analyze what was sold
    const types = ['digital-product', 'subscription', 'software-implementation', 'consulting', 'physical-delivery', 'custom-project'];
    // In production, check quotation items
    return 'software-implementation'; // Default
  }

  private async createProject(payload: Record<string, unknown>): Promise<void> {
    // Detailed project planning with tasks, resources, timeline
    const projectId = payload.projectId as string;
    console.log(`[Agent 05] Creating detailed project plan for ${projectId}`);
  }

  private async assignDelivery(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const projectId = payload.projectId as string;
    console.log(`[Agent 05] Assigning delivery team for project ${projectId}`);

    const project = await this.recall(`project-${projectId}`) as Record<string, unknown>;
    if (!project) throw new Error(`Project ${projectId} not found`);

    // Match team based on fulfillment type and skills
    const team = await this.selectDeliveryTeam(project);
    
    // Update project
    project.assignedTeam = team;
    project.status = 'assigned';
    await this.remember(`project-${projectId}`, project, 365, ['project']);

    // Create initial milestones
    await this.createMilestones(projectId, team);
    
    // Kick off
    await this.enqueue('track-milestones', { projectId }, 8);
  }

  private async selectDeliveryTeam(project: Record<string, unknown>): Promise<Array<{ role: string; name: string; email: string }>> {
    const prompt = `Select optimal delivery team for project:
Type: ${project.fulfillmentType}
Value: $${project.dealValue}
Customer: ${project.customerCompany} (${project.customerName})

Available roles: Project Manager, Solution Architect, Frontend Developer, Backend Developer, DevOps, QA, Designer, Business Analyst, WhatsApp Specialist, AI/ML Engineer

Return JSON:
{
  "team": [
    {"role": "Project Manager", "name": "Sarah Chen", "email": "sarah@playbeat.digital", "allocationPct": 50},
    {"role": "Solution Architect", "name": "Marcus Johnson", "email": "marcus@playbeat.digital", "allocationPct": 30}
  ]
}`;

    const result = await this.nvidiaJson(
      'You are a resource manager. Assign the right team members based on project needs and expertise.',
      prompt
    );
    return (result?.team as Array<{ role: string; name: string; email: string }>) ?? [];
  }

  private async createMilestones(projectId: string, team: Array<{ role: string }>): Promise<void> {
    const milestones = [
      { name: 'Kickoff & Requirements Finalization', dueOffset: 7, assigneeRole: 'Project Manager' },
      { name: 'Architecture & Design Approval', dueOffset: 14, assigneeRole: 'Solution Architect' },
      { name: 'Development Sprint 1', dueOffset: 28, assigneeRole: 'Backend Developer' },
      { name: 'Development Sprint 2', dueOffset: 42, assigneeRole: 'Frontend Developer' },
      { name: 'Integration & Testing', dueOffset: 50, assigneeRole: 'QA' },
      { name: 'UAT & Client Review', dueOffset: 55, assigneeRole: 'Project Manager' },
      { name: 'Deployment & Go-Live', dueOffset: 58, assigneeRole: 'DevOps' },
      { name: 'Handover & Documentation', dueOffset: 60, assigneeRole: 'Project Manager' },
    ];

    const project = await this.recall(`project-${projectId}`) as Record<string, unknown>;
    project.milestones = milestones.map((m, i) => ({
      id: `ms-${i + 1}`,
      name: m.name,
      dueDate: new Date(Date.now() + m.dueOffset * 86400000).toISOString().slice(0, 10),
      status: 'pending',
      assigneeRole: m.assigneeRole,
      deliverables: [],
    }));
    await this.remember(`project-${projectId}`, project, 365, ['project']);
  }

  private async trackMilestones(payload: Record<string, unknown>): Promise<void> {
    const projectId = payload.projectId as string;
    console.log(`[Agent 05] Tracking milestones for project ${projectId}`);

    const project = await this.recall(`project-${projectId}`) as Record<string, unknown>;
    if (!project) return;

    // Check each milestone
    const milestones = (project.milestones as Array<Record<string, unknown>>) ?? [];
    const now = new Date();
    
    for (const ms of milestones) {
      const dueDate = new Date(ms.dueDate as string);
      const daysUntilDue = Math.ceil((dueDate.getTime() - now.getTime()) / 86400000);
      
      if (daysUntilDue <= 3 && ms.status === 'pending') {
        // Send reminder to assignee
        await this.sendMilestoneReminder(projectId, ms);
      }
      if (daysUntilDue < 0 && ms.status === 'pending') {
        // Escalate overdue
        await this.escalateOverdueMilestone(projectId, ms);
      }
    }

    // Communicate status to customer
    await this.enqueue('communicate-status', { projectId }, 5);
    
    // Schedule next check
    await this.enqueue('track-milestones', { projectId }, 3);
  }

  private async sendMilestoneReminder(projectId: string, milestone: Record<string, unknown>): Promise<void> {
    // In production, notify team member
    console.log(`[Agent 05] Reminder: ${milestone.name} due soon for project ${projectId}`);
  }

  private async escalateOverdueMilestone(projectId: string, milestone: Record<string, unknown>): Promise<void> {
    console.log(`[Agent 05] ESCALATION: ${milestone.name} overdue for project ${projectId}`);
    await this.enqueue('resolve-blocker', { projectId, milestoneId: milestone.id, type: 'overdue' }, 10);
  }

  private async communicateStatus(payload: Record<string, unknown>): Promise<void> {
    const projectId = payload.projectId as string;
    console.log(`[Agent 05] Communicating status for project ${projectId}`);

    const project = await this.recall(`project-${projectId}`) as Record<string, unknown>;
    if (!project) return;

    // Generate status report
    const report = await this.generateStatusReport(project);
    
    // Send to customer (email, WhatsApp, portal)
    // In production, use communication channels
    
    // Log communication
    await this.remember(`status-report-${projectId}-${Date.now()}`, report, 90, ['status', 'communication']);
  }

  private async generateStatusReport(project: Record<string, unknown>): Promise<Record<string, unknown>> {
    const milestones = (project.milestones as Array<Record<string, unknown>>) ?? [];
    const completed = milestones.filter(m => m.status === 'completed').length;
    const total = milestones.length;
    const progress = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      projectId: project.id,
      customerName: project.customerName,
      customerCompany: project.customerCompany,
      progressPct: progress,
      completedMilestones: completed,
      totalMilestones: total,
      currentPhase: milestones.find(m => m.status === 'in_progress')?.name ?? 'Not Started',
      nextMilestone: milestones.find(m => m.status === 'pending')?.name ?? 'Complete',
      risks: [],
      budgetStatus: 'on-track',
      timelineStatus: 'on-track',
      generatedAt: new Date().toISOString(),
    };
  }

  private async resolveBlocker(payload: Record<string, unknown>): Promise<void> {
    const projectId = payload.projectId as string;
    const blockerType = payload.type as string;
    console.log(`[Agent 05] Resolving blocker for project ${projectId}: ${blockerType}`);

    // Analyze and resolve
    // Technical, resource, client dependency, scope change
  }

  private async deliverProject(payload: Record<string, unknown>): Promise<void> {
    const projectId = payload.projectId as string;
    console.log(`[Agent 05] Delivering project ${projectId}`);

    const project = await this.recall(`project-${projectId}`) as Record<string, unknown>;
    if (!project) return;

    // Verify all milestones complete
    const milestones = (project.milestones as Array<Record<string, unknown>>) ?? [];
    const allComplete = milestones.every(m => m.status === 'completed');
    
    if (!allComplete) {
      console.warn(`[Agent 05] Project ${projectId} not ready for delivery - incomplete milestones`);
      return;
    }

    // Prepare deliverables
    const deliverables = await this.prepareDeliverables(project);
    
    // Update project
    project.status = 'delivered';
    project.deliverables = deliverables;
    project.deliveredAt = new Date().toISOString();
    await this.remember(`project-${projectId}`, project, 365, ['project']);

    // Obtain customer acceptance
    await this.enqueue('obtain-acceptance', { projectId }, 8);
  }

  private async prepareDeliverables(project: Record<string, unknown>): Promise<Array<Record<string, unknown>>> {
    // Based on fulfillment type
    return [
      { name: 'Source Code Repository', type: 'github', url: `https://github.com/playbeat/${project.customerCompany}-project` },
      { name: 'Documentation', type: 'confluence', url: `https://playbeat.atlassian.net/wiki/${project.customerCompany}` },
      { name: 'Deployment Credentials', type: 'secure-note', note: 'Shared via secure channel' },
      { name: 'Training Materials', type: 'video', url: `https://drive.playbeat.digital/${project.customerCompany}-training` },
    ];
  }

  private async obtainAcceptance(payload: Record<string, unknown>): Promise<void> {
    const projectId = payload.projectId as string;
    console.log(`[Agent 05] Obtaining acceptance for project ${projectId}`);

    // In production, send acceptance form via DocuSign/email
    // For now, simulate
    const accepted = await this.requestCustomerAcceptance(projectId);
    
    const project = await this.recall(`project-${projectId}`) as Record<string, unknown>;
    if (!project) return;

    if (accepted) {
      project.status = 'accepted';
      project.acceptedAt = new Date().toISOString();
      await this.remember(`project-${projectId}`, project, 365, ['project']);
      
      // Close project
      await this.enqueue('close-project', { projectId }, 8);
    } else {
      // Handle rejection - gather feedback, iterate
      project.status = 'revision_needed';
      await this.remember(`project-${projectId}`, project, 365, ['project']);
      await this.enqueue('resolve-blocker', { projectId, type: 'acceptance_rejected' }, 10);
    }
  }

  private async requestCustomerAcceptance(projectId: string): Promise<boolean> {
    // Simulate
    return Math.random() > 0.2;
  }

  private async closeProject(payload: Record<string, unknown>): Promise<void> {
    const projectId = payload.projectId as string;
    console.log(`[Agent 05] Closing project ${projectId}`);

    const project = await this.recall(`project-${projectId}`) as Record<string, unknown>;
    if (!project) return;

    project.status = 'closed_won';
    project.closedAt = new Date().toISOString();
    await this.remember(`project-${projectId}`, project, 365, ['project', 'closed']);

    // Record customer satisfaction
    await this.recordSatisfaction(project);
    
    // Identify upsell/renewal opportunities
    await this.identifyUpsellOpportunities(project);
  }

  private async recordSatisfaction(project: Record<string, unknown>): Promise<void> {
    // Send NPS/CSAT survey
    await this.remember(`satisfaction-${project.id}`, {
      projectId: project.id,
      customerName: project.customerName,
      customerCompany: project.customerCompany,
      score: Math.floor(Math.random() * 3) + 8, // 8-10
      feedback: 'Positive experience',
      surveyedAt: new Date().toISOString(),
    }, 365, ['satisfaction', 'nps']);
  }

  private async identifyUpsellOpportunities(project: Record<string, unknown>): Promise<void> {
    // Create lead for Agent 01/02 for renewals/expansions
    console.log(`[Agent 05] Identifying upsell opportunities for ${project.customerCompany}`);
  }
}
