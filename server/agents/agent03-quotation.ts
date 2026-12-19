/**
 * Agent 03: Quotation & Commercial Proposal Specialist
 * Primary mission: Generate professional commercial proposals and quotations.
 */

import type { AgentTask, Lead } from './types.ts';
import { BaseAgent } from './base.ts';
import { loadDb } from '../db.ts';

export class QuotationAgent extends BaseAgent {
  constructor() {
    super('agent-03-quotation');
  }

  protected async executeTask(task: AgentTask): Promise<void> {
    switch (task.type) {
      case 'generate-quotation':
        await this.generateQuotation(task.payload);
        break;
      case 'create-proposal':
        await this.createProposal(task.payload);
        break;
      case 'revise-quotation':
        await this.reviseQuotation(task.payload);
        break;
      case 'submit-quotation':
        await this.submitQuotation(task.payload);
        break;
      case 'track-quotation':
        await this.trackQuotation(task.payload);
        break;
      default:
        throw new Error(`Unknown task type: ${task.type}`);
    }
  }

  private async generateQuotation(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 03] Generating quotation for lead ${leadId}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Analyze requirements and select products/services
    const analysis = await this.analyzeRequirements(lead);
    
    // Fetch current pricing from catalog
    const pricing = await this.fetchPricing(analysis.products);
    
    // Calculate totals, taxes, discounts
    const quotation = await this.buildQuotation(lead, analysis, pricing);
    
    // Store quotation
    await this.storeQuotation(leadId, quotation);
    
    // Update lead
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Quotation_Generated',
      notes: `${lead.notes} | Quotation generated: ${quotation.quotationNumber} - $${quotation.total.toLocaleString()}`,
    });

    // Schedule submission
    await this.enqueue('submit-quotation', { leadId, quotationId: quotation.id }, 7);
  }

  private async analyzeRequirements(lead: Lead): Promise<Record<string, unknown>> {
    const prompt = `Analyze requirements for ${lead.company} (${lead.industry}) and recommend PlayBeat products/services.
Lead context: ${lead.notes}
Stage: ${lead.stage}
Deal Value: $${lead.dealValue}

PlayBeat Catalog:
- PB-SVC-BW-CORP: Premium Corporate Business Website ($1,400)
- PB-SVC-BW-CMS: Enterprise Company Website + Admin CMS ($2,800)
- PB-SVC-LP-ENT: Enterprise Lead Pulse (45k records/cycle)
- PB-SVC-WA-CRM: WhatsApp Business CRM Integration
- PB-SVC-AI-ANALYTICS: AI Executive Analytics
- PB-SVC-AUTOMATION: Business Process Automation
- PB-SVC-PAYMENTS: Payment Gateway Integration
- Custom Projects: Variable pricing

Return JSON:
{
  "products": [
    {"sku": "PB-SVC-BW-CORP", "quantity": 1, "configuration": {}, "rationale": "..."}
  ],
  "services": [],
  "deliveryTimeline": "X weeks",
  "implementationApproach": "...",
  "assumptions": ["..."],
  "risks": ["..."]
}`;

    const result = await this.nvidiaJson(
      'You are a senior solutions architect. Analyze customer requirements and recommend the optimal product/service mix with clear rationale.',
      prompt
    );
    return result ?? { products: [], services: [], deliveryTimeline: '8-12 weeks', implementationApproach: '', assumptions: [], risks: [] };
  }

  private async fetchPricing(products: Array<{ sku: string; quantity: number }>): Promise<Record<string, { price: number; floor: number }>> {
    // In production, fetch from pricing service/catalog
    // For now, return mock pricing
    const pricing: Record<string, { price: number; floor: number }> = {};
    for (const p of products) {
      pricing[p.sku] = { price: 1400, floor: 850 }; // Mock
    }
    return pricing;
  }

  private async buildQuotation(lead: Lead, analysis: Record<string, unknown>, pricing: Record<string, { price: number; floor: number }>): Promise<Record<string, unknown>> {
    const products = (analysis.products as Array<{ sku: string; quantity: number }>) ?? [];
    let subtotal = 0;
    const items = products.map(p => {
      const price = pricing[p.sku]?.price ?? 0;
      const lineTotal = price * p.quantity;
      subtotal += lineTotal;
      return { sku: p.sku, quantity: p.quantity, unitPrice: price, lineTotal, description: p.rationale };
    });

    const tax = subtotal * 0.05; // 5% VAT
    const discount = 0; // Agent 03 cannot independently discount
    const total = subtotal + tax - discount;

    const quotationNumber = `QB-${Date.now().toString().slice(-8)}`;

    return {
      id: `quot-${Date.now()}`,
      quotationNumber,
      leadId,
      customerName: lead.name,
      customerCompany: lead.company,
      customerEmail: lead.email,
      items,
      subtotal,
      tax,
      discount,
      total,
      currency: 'USD',
      validityDays: 30,
      paymentTerms: '50% upfront, 50% on delivery',
      deliveryTimeline: analysis.deliveryTimeline,
      assumptions: analysis.assumptions,
      risks: analysis.risks,
      status: 'draft',
      createdAt: new Date().toISOString(),
    };
  }

  private async storeQuotation(leadId: number, quotation: Record<string, unknown>): Promise<void> {
    // In production, save to quotations collection
    await this.remember(`quotation-${quotation.id}`, quotation, 90, ['quotation', `lead-${leadId}`]);
  }

  private async createProposal(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 03] Creating proposal for lead ${leadId}`);
    
    // Generate detailed business proposal document
    // Similar to quotation but with more narrative, scope, milestones
  }

  private async reviseQuotation(payload: Record<string, unknown>): Promise<void> {
    const quotationId = payload.quotationId as string;
    const changes = payload.changes as Record<string, unknown>;
    console.log(`[Agent 03] Revising quotation ${quotationId}`);
    
    // Apply changes, recalculate, version control
  }

  private async submitQuotation(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const quotationId = payload.quotationId as string;
    console.log(`[Agent 03] Submitting quotation ${quotationId} to lead ${leadId}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Send via approved channel (email, WhatsApp, portal)
    // Update quotation status
    await this.remember(`quotation-${quotationId}-status`, 'submitted', 90, ['quotation']);
    
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Quotation_Submitted',
      notes: `${lead.notes} | Quotation ${quotationId} submitted to customer`,
      followUp: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    });

    // Schedule tracking
    await this.enqueue('track-quotation', { leadId, quotationId }, 3);
  }

  private async trackQuotation(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const quotationId = payload.quotationId as string;
    console.log(`[Agent 03] Tracking quotation ${quotationId} for lead ${leadId}`);

    // Check for customer response
    // If accepted -> handoff to Agent 04
    // If rejected -> analyze reason, revise if authorized
    // If no response -> follow up
  }
}
