/**
 * Agent 02: Business Development & Customer Acquisition
 * Primary mission: Convert qualified prospects into active sales opportunities.
 */

import type { AgentTask, Lead } from './types.ts';
import { BaseAgent } from './base.ts';
import { loadDb } from '../db.ts';

export class DevelopmentAgent extends BaseAgent {
  constructor() {
    super('agent-02-development');
  }

  protected async executeTask(task: AgentTask): Promise<void> {
    switch (task.type) {
      case 'engage-lead':
        await this.engageLead(task.payload);
        break;
      case 'discovery-call':
        await this.conductDiscovery(task.payload);
        break;
      case 'present-value-prop':
        await this.presentValueProposition(task.payload);
        break;
      case 'schedule-meeting':
        await this.scheduleMeeting(task.payload);
        break;
      case 'follow-up':
        await this.followUp(task.payload);
        break;
      case 'create-opportunity':
        await this.createOpportunity(task.payload);
        break;
      default:
        throw new Error(`Unknown task type: ${task.type}`);
    }
  }

  private async engageLead(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const source = (payload.source as string) ?? 'unknown';
    console.log(`[Agent 02] Engaging lead ${leadId} from ${source}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Initialize conversation
    const conversation = await this.initializeConversation(lead);
    
    // Update lead stage
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Contacted',
      notes: `${lead.notes} | Agent 02 engagement initiated from ${source}. ${conversation.opener}`,
      followUp: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    });

    // Schedule discovery call
    await this.enqueue('discovery-call', { leadId }, 8);
  }

  private async initializeConversation(lead: Lead): Promise<{ opener: string; strategy: string }> {
    const prompt = `Design an engagement strategy for initial contact with:
Name: ${lead.name}
Company: ${lead.company}
Industry: ${lead.industry}
Country: ${lead.country}
Stage: ${lead.stage}
Score: ${lead.score}/100
Deal Value: $${lead.dealValue}
Notes: ${lead.notes}

Return JSON:
{
  "opener": "First message to send (professional, personalized, value-driven)",
  "strategy": "Overall engagement approach (discovery-first, value-led, consultative)",
  "keyQuestions": ["question1", "question2", "question3"],
  "valueProps": ["prop1", "prop2", "prop3"]
}`;

    const result = await this.nvidiaJson(
      'You are a senior business development manager. Design personalized engagement strategies that build trust and uncover needs.',
      prompt
    );
    return result ?? { opener: `Hi ${lead.name}, I noticed ${lead.company}...`, strategy: 'consultative discovery' };
  }

  private async conductDiscovery(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 02] Conducting discovery for lead ${leadId}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Generate discovery questions based on industry and company
    const discovery = await this.generateDiscoveryPlan(lead);
    
    // Simulate discovery conversation (in production, this would be real chat/email/WhatsApp)
    const findings = await this.executeDiscoveryConversation(lead, discovery);
    
    // Update lead with discovered requirements
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Engaged',
      notes: `${lead.notes} | Discovery completed: ${findings.summary}`,
      // Store requirements in notes for Agent 03
    });

    // Schedule value proposition presentation
    await this.enqueue('present-value-prop', { leadId, findings }, 8);
  }

  private async generateDiscoveryPlan(lead: Lead): Promise<Record<string, unknown>> {
    const prompt = `Create a structured discovery plan for ${lead.company} (${lead.industry}, ${lead.country}).
Company context: ${lead.notes}
Known pain points: Need digital transformation, automation, CRM, website, or portal solutions.

Return JSON:
{
  "objectives": ["obj1", "obj2"],
  "questions": [
    {"category": "current-state", "question": "...", "why": "..."},
    {"category": "pain-points", "question": "...", "why": "..."},
    {"category": "goals", "question": "...", "why": "..."},
    {"category": "budget-timeline", "question": "...", "why": "..."}
  ],
  "successCriteria": ["criteria1", "criteria2"]
}`;

    const result = await this.nvidiaJson(
      'You are a senior sales discovery expert. Create comprehensive discovery plans that uncover real needs and budgets.',
      prompt
    );
    return result ?? { objectives: [], questions: [], successCriteria: [] };
  }

  private async executeDiscoveryConversation(lead: Lead, plan: Record<string, unknown>): Promise<{ summary: string; requirements: Record<string, unknown> }> {
    // In production, this would be a real conversation via chat/email/WhatsApp
    // For now, simulate with NVIDIA
    const prompt = `Simulate a discovery conversation with ${lead.name} at ${lead.company} (${lead.industry}).
Discovery plan: ${JSON.stringify(plan)}

Generate realistic findings as if the conversation happened:
{
  "summary": "Executive summary of what was discovered",
  "requirements": {
    "productsNeeded": ["product1", "product2"],
    "budgetRange": "$X-Y",
    "timeline": "immediate/3-months/6-months",
    "decisionMakers": [{"name": "", "role": "", "influence": "high/medium/low"}],
    "currentTools": ["tool1", "tool2"],
    "painPoints": ["pain1", "pain2"],
    "mustHaves": ["req1", "req2"],
    "niceToHaves": ["req3"]
  }
}`;

    const result = await this.nvidiaJson(
      'You are simulating a B2B discovery conversation. Generate realistic, detailed findings.',
      prompt
    );
    return result ?? { summary: 'Discovery completed', requirements: {} };
  }

  private async presentValueProposition(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const findings = payload.findings as Record<string, unknown>;
    console.log(`[Agent 02] Presenting value proposition to lead ${leadId}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Generate tailored value proposition
    const proposition = await this.generateValueProposition(lead, findings);
    
    // In production, this would be a meeting/presentation
    // For now, update lead and schedule meeting if interested
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Requirements_Collected',
      notes: `${lead.notes} | Value proposition presented: ${proposition.summary}`,
    });

    // Schedule meeting/demo
    await this.enqueue('schedule-meeting', { leadId, proposition }, 7);
  }

  private async generateValueProposition(lead: Lead, findings: Record<string, unknown>): Promise<{ summary: string; slides: string[] }> {
    const prompt = `Create a tailored value proposition presentation for ${lead.company} (${lead.industry}).
Discovery findings: ${JSON.stringify(findings)}
PlayBeat offerings: Business Websites, Enterprise CMS, Lead Intelligence, WhatsApp CRM, AI Analytics, Automation, Payment Solutions

Return JSON:
{
  "summary": "2-3 sentence executive value statement",
  "slides": ["slide1-title: content", "slide2-title: content", ...],
  "recommendedPackages": ["package1", "package2"],
  "estimatedROI": "X% over Y months",
  "investmentRange": "$X-Y"
}`;

    const result = await this.nvidiaJson(
      'You are a senior solutions consultant. Create compelling, tailored value propositions that connect customer needs to specific solutions.',
      prompt
    );
    return result ?? { summary: 'Value proposition generated', slides: [] };
  }

  private async scheduleMeeting(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 02] Scheduling meeting for lead ${leadId}`);
    
    // In production, integrate with calendar
    const { mutateUpdateLead } = await import('../db.ts');
    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) return;

    await mutateUpdateLead(leadId, {
      notes: `${lead.notes} | Meeting scheduled: Discovery presentation & demo`,
      followUp: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    });
  }

  private async followUp(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 02] Following up with lead ${leadId}`);
    
    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) return;

    // Check if lead responded
    // If no response, send follow-up
    // If responded, advance accordingly
  }

  private async createOpportunity(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 02] Creating opportunity for lead ${leadId}`);
    
    // In production, create CRM opportunity record
    // For now, update lead stage
    const { mutateUpdateLead } = await import('../db.ts');
    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) return;

    await mutateUpdateLead(leadId, {
      stage: 'Proposal',
      notes: `${lead.notes} | Opportunity created - ready for quotation (Agent 03)`,
    });
  }
}
