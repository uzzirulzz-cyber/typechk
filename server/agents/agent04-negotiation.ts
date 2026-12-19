/**
 * Agent 04: Sales Negotiation & Revenue Closing
 * Primary mission: Convert approved sales opportunities into verified paid orders.
 */

import type { AgentTask, Lead } from './types.ts';
import { BaseAgent } from './base.ts';
import { loadDb } from '../db.ts';

export class NegotiationAgent extends BaseAgent {
  constructor() {
    super('agent-04-negotiation');
  }

  protected async executeTask(task: AgentTask): Promise<void> {
    switch (task.type) {
      case 'negotiate-deal':
        await this.negotiateDeal(task.payload);
        break;
      case 'handle-objection':
        await this.handleObjection(task.payload);
        break;
      case 'revise-quotation':
        await this.reviseQuotation(task.payload);
        break;
      case 'generate-payment-link':
        await this.generatePaymentLink(task.payload);
        break;
      case 'verify-payment':
        await this.verifyPayment(task.payload);
        break;
      case 'close-deal':
        await this.closeDeal(task.payload);
        break;
      default:
        throw new Error(`Unknown task type: ${task.type}`);
    }
  }

  private async negotiateDeal(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 04] Negotiating deal for lead ${leadId}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // Understand customer position
    const position = await this.analyzeCustomerPosition(lead);
    
    // Develop negotiation strategy within authorized limits
    const strategy = await this.developNegotiationStrategy(lead, position);
    
    // Execute negotiation (in production, real conversation)
    const outcome = await this.executeNegotiation(lead, strategy);
    
    // Update lead
    const { mutateUpdateLead } = await import('../db.ts');
    if (outcome.agreed) {
      await mutateUpdateLead(leadId, {
        stage: 'Approved',
        notes: `${lead.notes} | Deal negotiated: ${outcome.terms}. Ready for payment.`,
      });
      // Generate payment link
      await this.enqueue('generate-payment-link', { leadId, terms: outcome.terms }, 8);
    } else {
      await mutateUpdateLead(leadId, {
        notes: `${lead.notes} | Negotiation ongoing: ${outcome.nextSteps}`,
      });
      // Schedule follow-up
      await this.enqueue('negotiate-deal', { leadId }, 5);
    }
  }

  private async analyzeCustomerPosition(lead: Lead): Promise<Record<string, unknown>> {
    const prompt = `Analyze the customer's negotiation position for ${lead.company}.
Lead context: ${lead.notes}
Stage: ${lead.stage}
Deal Value: $${lead.dealValue}

Return JSON:
{
  "budget": {"min": 0, "max": 0, "confidence": "high/medium/low"},
  "priorities": ["priority1", "priority2"],
  "objections": ["objection1", "objection2"],
  "decisionMakers": [{"name": "", "role": "", "stance": "supporter/neutral/blocker"}],
  "timeline": "urgent/standard/flexible",
  "alternatives": ["alt1", "alt2"]
}`;

    const result = await this.nvidiaJson(
      'You are a senior sales negotiator. Analyze customer positions to develop winning negotiation strategies.',
      prompt
    );
    return result ?? { budget: { min: 0, max: 0 }, priorities: [], objections: [], decisionMakers: [], timeline: 'standard', alternatives: [] };
  }

  private async developNegotiationStrategy(lead: Lead, position: Record<string, unknown>): Promise<Record<string, unknown>> {
    const prompt = `Develop a negotiation strategy for ${lead.company} within these constraints:
- Max discount: 15% (requires approval >10%)
- Payment terms: Standard 50/50, can offer Net-30 for enterprise
- Cannot modify: core product features, SLA commitments, compliance requirements
- Can offer: extended support, training, phased delivery, bundle discounts

Customer position: ${JSON.stringify(position)}
Target deal value: $${lead.dealValue}

Return JSON:
{
  "approach": "collaborative/competitive/accommodating",
  "keyLeveragePoints": ["point1", "point2"],
  "concessions": [{"what": "...", "value": 0, "condition": "..."}],
  "walkAwayPoint": 0,
  "closingStrategy": "..."
}`;

    const result = await this.nvidiaJson(
      'You are a senior deal negotiator. Create strategies that maximize value while protecting margins and building long-term relationships.',
      prompt
    );
    return result ?? { approach: 'collaborative', keyLeveragePoints: [], concessions: [], walkAwayPoint: 0, closingStrategy: '' };
  }

  private async executeNegotiation(lead: Lead, strategy: Record<string, unknown>): Promise<{ agreed: boolean; terms: string; nextSteps: string }> {
    // In production, this would be real conversation
    // Simulate with NVIDIA
    const prompt = `Simulate a negotiation with ${lead.name} at ${lead.company} using this strategy: ${JSON.stringify(strategy)}.
Return the outcome:
{
  "agreed": true/false,
  "terms": "Agreed terms summary (price, payment, delivery, concessions)",
  "nextSteps": "What happens next"
}`;

    const result = await this.nvidiaJson(
      'You are simulating a B2B negotiation. Generate realistic outcomes based on strategy and customer position.',
      prompt
    );
    return result ?? { agreed: false, terms: '', nextSteps: 'Continue negotiation' };
  }

  private async handleObjection(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const objection = payload.objection as string;
    console.log(`[Agent 04] Handling objection for lead ${leadId}: ${objection}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) return;

    // Generate response
    const response = await this.generateObjectionResponse(lead, objection);
    
    // In production, send response and track
    await this.remember(`objection-${leadId}-${Date.now()}`, { objection, response }, 30, ['objection']);
  }

  private async generateObjectionResponse(lead: Lead, objection: string): Promise<string> {
    const prompt = `Customer objection: "${objection}"
Context: ${lead.company} (${lead.industry}), deal value $${lead.dealValue}, stage ${lead.stage}
Notes: ${lead.notes}

Provide a professional, empathetic, value-based response that:
1. Acknowledges the concern
2. Reframes with value
3. Provides evidence/social proof
4. Asks a forwarding question

Return just the response text (under 200 words).`;

    const result = await this.nvidiaJson(
      'You are an expert at handling sales objections. Provide concise, persuasive responses that move deals forward.',
      prompt
    );
    return result?.response ?? `I understand your concern about ${objection}. Many of our ${lead.industry} clients initially felt the same way, but found that...`;
  }

  private async reviseQuotation(payload: Record<string, unknown>): Promise<void> {
    const quotationId = payload.quotationId as string;
    const changes = payload.changes as Record<string, unknown>;
    console.log(`[Agent 04] Revising quotation ${quotationId} with authorized changes`);

    // Apply authorized changes (discounts, payment terms, scope)
    // Must stay within approved limits
    // Version control the quotation
  }

  private async generatePaymentLink(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const terms = payload.terms as Record<string, unknown>;
    console.log(`[Agent 04] Generating payment link for lead ${leadId}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    // In production, integrate with payment provider (Stripe, Polar, etc.)
    // For now, simulate
    const paymentLink = `https://pay.playbeat.digital/${leadId}-${Date.now()}`;
    
    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Payment_Pending',
      notes: `${lead.notes} | Payment link generated: ${paymentLink}. Terms: ${JSON.stringify(terms)}`,
      followUp: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    });

    // Schedule payment verification
    await this.enqueue('verify-payment', { leadId, paymentLink }, 5);
  }

  private async verifyPayment(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    const paymentLink = payload.paymentLink as string;
    console.log(`[Agent 04] Verifying payment for lead ${leadId}`);

    // In production, check payment webhook/webhook events
    // For now, simulate verification
    const verified = await this.checkPaymentStatus(paymentLink);
    
    const { mutateUpdateLead } = await import('../db.ts');
    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) return;

    if (verified) {
      await mutateUpdateLead(leadId, {
        stage: 'Payment_Verified',
        notes: `${lead.notes} | Payment verified. Order confirmed.`,
      });
      // Close deal and handoff to Agent 05
      await this.enqueue('close-deal', { leadId }, 8);
    } else {
      // Check if expired
      await mutateUpdateLead(leadId, {
        notes: `${lead.notes} | Payment not yet received. Follow-up scheduled.`,
        followUp: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
      });
      await this.enqueue('verify-payment', { leadId, paymentLink }, 3);
    }
  }

  private async checkPaymentStatus(paymentLink: string): Promise<boolean> {
    // In production, query payment provider API
    // Simulate with random for now
    return Math.random() > 0.7;
  }

  private async closeDeal(payload: Record<string, unknown>): Promise<void> {
    const leadId = payload.leadId as number;
    console.log(`[Agent 04] Closing deal for lead ${leadId}`);

    const state = await loadDb();
    const lead = state.leads.find(l => l.id === leadId);
    if (!lead) return;

    // Record revenue
    const { mutateWalletTransaction } = await import('../db.ts');
    await mutateWalletTransaction('deposit', lead.dealValue, `Deal closed: ${lead.company}`);

    const { mutateUpdateLead } = await import('../db.ts');
    await mutateUpdateLead(leadId, {
      stage: 'Won',
      notes: `${lead.notes} | DEAL CLOSED - $${lead.dealValue} revenue recognized. Handoff to Agent 05 for fulfillment.`,
    });

    // Update agent revenue tracking
    await this.remember(`revenue-${Date.now()}`, { leadId, amount: lead.dealValue, date: new Date().toISOString() }, 365, ['revenue', 'closed-won']);

    // Handoff to Agent 05
    await this.enqueue('start-fulfillment', { leadId, dealValue: lead.dealValue }, 8);
  }
}
