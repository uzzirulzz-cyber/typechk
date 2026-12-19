/**
 * Agent 01: Global Business Intelligence & Prospecting
 * Primary mission: Find qualified global business opportunities.
 */

import type { AgentTask, Lead } from './types.ts';
import { BaseAgent } from './base.ts';
import { loadDb, saveDb, mutateCreateLead } from '../db.ts';

export class IntelligenceAgent extends BaseAgent {
  constructor() {
    super('agent-01-intelligence');
  }

  protected async executeTask(task: AgentTask): Promise<void> {
    switch (task.type) {
      case 'discover-prospects':
        await this.discoverProspects(task.payload);
        break;
      case 'enrich-lead':
        await this.enrichLead(task.payload);
        break;
      case 'score-lead':
        await this.scoreLead(task.payload);
        break;
      case 'initiate-outreach':
        await this.initiateOutreach(task.payload);
        break;
      case 'schedule-followup':
        await this.scheduleFollowup(task.payload);
        break;
      default:
        throw new Error(`Unknown task type: ${task.type}`);
    }
  }

  private async discoverProspects(payload: Record<string, unknown>): Promise<void> {
    const { region, industry, maxResults = 20 } = payload;
    console.log(`[Agent 01] Discovering prospects in ${region ?? 'global'} for ${industry ?? 'all industries'}`);

    // Use NVIDIA to generate search strategies and identify target companies
    const strategy = await this.generateProspectingStrategy(region as string, industry as string, maxResults as number);
    
    // Execute discovery (in real implementation, this would call external APIs)
    const prospects = await this.executeDiscovery(strategy);
    
    // Create leads in CRM
    for (const prospect of prospects) {
      await this.createLeadFromProspect(prospect);
    }

    // Store strategy for future reference
    await this.remember(`prospecting-strategy-${Date.now()}`, strategy, 7, ['prospecting', 'strategy']);
  }

  private async generateProspectingStrategy(region: string, industry: string, maxResults: number): Promise<Record<string, unknown>> {
    const prompt = `Generate a prospecting strategy for PlayBeat Global Ecosystem to find qualified B2B leads.
Region: ${region || 'Global'}
Target Industry: ${industry || 'Technology, Real Estate, Education, Healthcare, Finance, Logistics'}
Max Results: ${maxResults}

Return JSON with:
{
  "searchQueries": ["query1", "query2", ...],
  "targetCompanyProfiles": [{ "size": "SME", "revenueRange": "$1M-10M", "techMaturity": "medium" }],
  "dataSources": ["source1", "source2"],
  "qualificationCriteria": { "minScore": 60, "mustHave": ["website", "contact-info"], "niceToHave": ["linkedin", "crms"] }
}`;

    const result = await this.nvidiaJson(
      'You are a senior business intelligence analyst for PlayBeat Global Ecosystem. Generate actionable prospecting strategies.',
      prompt
    );
    return result ?? { searchQueries: [], targetCompanyProfiles: [], dataSources: [], qualificationCriteria: { minScore: 60 } };
  }

  private async executeDiscovery(strategy: Record<string, unknown>): Promise<Array<Record<string, unknown>>> {
    // In production, this would call external APIs (LinkedIn, Apollo, Clearbit, etc.)
    // For now, return simulated prospects based on strategy
    const mockProspects = [
      { name: 'Acme Corp', company: 'Acme Industries', country: 'US', industry: 'Manufacturing', website: 'https://acme.com', source: 'LinkedIn' },
      { name: 'GlobalTech Solutions', company: 'GlobalTech', country: 'UK', industry: 'Technology', website: 'https://globaltech.co.uk', source: 'Apollo' },
      { name: 'Meridian Real Estate', company: 'Meridian Properties', country: 'AE', industry: 'Real Estate', website: 'https://meridian.ae', source: 'Clearbit' },
    ];
    return mockProspects.slice(0, (strategy.maxResults as number) ?? 20);
  }

  private async createLeadFromProspect(prospect: Record<string, unknown>): Promise<void> {
    const { mutateCreateLead } = await import('../db.ts');
    await mutateCreateLead({
      name: String(prospect.name ?? 'Unknown'),
      company: String(prospect.company ?? 'Unknown'),
      country: String(prospect.country ?? 'Global'),
      industry: String(prospect.industry ?? 'Technology'),
      stage: 'New',
      score: 50,
      dealValue: 5000,
      website: String(prospect.website ?? ''),
      source: String(prospect.source ?? 'Agent 01 Discovery'),
      notes: `Discovered via ${prospect.source}: ${prospect.company}`,
    });
  }

  private async enrichLead(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 01] Enriching lead ${leadId}`);
    
    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Use NVIDIA to research and enrich
    const enrichment = await this.researchCompany(lead.company, lead.country, lead.industry);
    
    // Update lead with enrichment
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      enriched: true,
      notes: `${lead.notes} | Enrichment: ${enrichment.summary}`,
      ...enrichment.fields,
    });

    await this.remember(`enrichment-${leadId}`, enrichment, 30, ['enrichment', `lead-${leadId}`]);
  }

  private async researchCompany(company: string, country: string, industry: string): Promise<{ summary: string; fields: Partial<Lead> }> {
    const prompt = `Research ${company} (${country}, ${industry}) for B2B sales intelligence.
Return JSON with:
{
  "summary": "2-3 sentence executive summary",
  "fields": {
    "website": "verified URL or empty",
    "phone": "verified phone or empty",
    "employees": 0,
    "revenue": 0,
    "techStack": ["tech1", "tech2"],
    "painPoints": ["pain1", "pain2"],
    "decisionMakers": [{"name": "", "role": "", "linkedin": ""}]
  }
}`;

    const result = await this.nvidiaJson(
      'You are a business intelligence researcher. Provide accurate, verified company intelligence.',
      prompt
    );
    return result ?? { summary: '', fields: {} };
  }

  private async scoreLead(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 01] Scoring lead ${leadId}`);
    
    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    const { scoreAndEnrichLead } = await import('../ai.ts');
    const result = await scoreAndEnrichLead(lead);
    
    if (result.score !== undefined) {
      const { mutateUpdateLead } = await import('../db.ts');
      await mutateUpdateLead(leadId, {
        score: result.score,
        enriched: true,
        notes: `${lead.notes} | AI Score: ${result.score}/100 - ${result.rationale}`,
      });
    }
  }

  private async initiateOutreach(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const channel = (payload.channel as string) ?? 'email';
    console.log(`[Agent 01] Initiating ${channel} outreach to lead ${leadId}`);
    
    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Generate personalized outreach message
    const message = await this.generateOutreachMessage(lead, channel);
    
    // In production, send via appropriate channel (email, WhatsApp, LinkedIn)
    // For now, log and update lead
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Contacted',
      notes: `${lead.notes} | ${channel.toUpperCase()} outreach sent: ${message.subject ?? message.body?.slice(0, 100)}`,
      followUp: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    });

    // Schedule follow-up
    await this.enqueue('schedule-followup', { leadId, channel, attempt: 1 }, 5);
  }

  private async generateOutreachMessage(lead: Lead, channel: string): Promise<{ subject?: string; body: string }> {
    const prompt = `Write a personalized ${channel} outreach message for:
Name: ${lead.name}
Company: ${lead.company}
Industry: ${lead.industry}
Country: ${lead.country}
Stage: ${lead.stage}
Notes: ${lead.notes}

Requirements:
- Professional, concise, value-focused
- Reference specific company context
- Clear call-to-action
- ${channel === 'email' ? 'Include subject line' : 'Under 160 characters for WhatsApp/SMS'}

Return JSON: { "subject": "...", "body": "..." }`;

    const result = await this.nvidiaJson(
      'You are a senior B2B sales development representative. Write high-converting outreach messages.',
      prompt
    );
    return result ?? { subject: 'Partnership Opportunity', body: `Hi ${lead.name}, I noticed ${lead.company}...` };
  }

  private async scheduleFollowup(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const attempt = (payload.attempt as number) ?? 1;
    const maxAttempts = 3;
    
    if (attempt > maxAttempts) {
      console.log(`[Agent 01] Max follow-up attempts reached for lead ${leadId}`);
      return;
    }

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead || lead.stage === 'Qualified' || lead.stage === 'Proposal') {
      console.log(`[Agent 01] Lead ${leadId} already progressed, skipping follow-up`);
      return;
    }

    // Send follow-up
    await this.initiateOutreach({ leadId, channel: 'email' });
    
    // Schedule next follow-up in 5 days
    await this.enqueue('schedule-followup', { leadId, attempt: attempt + 1 }, 3);
  }
}
