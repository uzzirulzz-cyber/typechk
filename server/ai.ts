import type { AiInsightReport, EcosystemState, Lead } from '../src/types.ts';

const NVIDIA_API_BASE = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_MODEL = (process.env['NVIDIA_MODEL'] || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning').trim();
const NVIDIA_API_KEY = (process.env['NVIDIA_API_KEY'] || '').trim();

interface NvidiaMessage {
  role: 'system' | 'user';
  content: string;
}

interface NvidiaChatResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
      refusal?: string | null;
    };
  }>;
  error?: { message?: string } | null;
}

interface NvidiaCallOptions {
  maxTokens?: number;
  reasoningBudget?: number;
  jsonMode?: boolean;
}

export async function callNvidia(
  messages: NvidiaMessage[],
  options: NvidiaCallOptions = {}
): Promise<{ text?: string; error?: string; statusCode?: number }> {
  if (!NVIDIA_API_KEY) {
    return { error: 'NVIDIA_API_KEY is not configured in Settings > Secrets.', statusCode: 503 };
  }

  const maxTokens = options.maxTokens ?? 8192;
  const reasoningBudget = options.reasoningBudget ?? 4096;

  try {
    const res = await fetch(NVIDIA_API_BASE, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${NVIDIA_API_KEY}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: NVIDIA_MODEL,
        messages,
        max_tokens: maxTokens,
        reasoning_budget: reasoningBudget,
        stream: false,
        temperature: 0.6,
        top_p: 0.95,
        ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });

    const payload = (await res.json().catch(() => null)) as NvidiaChatResponse | null;

    if (!res.ok) {
      return {
        error: payload?.error?.message || `NVIDIA API request failed (${res.status}).`,
        statusCode: res.status >= 500 || res.status === 429 ? 502 : res.status,
      };
    }

    const choice = payload?.choices?.[0];
    const text = (choice?.message?.content || '').trim();
    if (!text) {
      return {
        error:
          choice?.message?.refusal ||
          (choice?.finish_reason === 'length'
            ? 'NVIDIA response exceeded its token budget.'
            : 'NVIDIA returned an empty response.'),
        statusCode: 502,
      };
    }

    return { text };
  } catch (err: any) {
    return {
      error: err?.message || 'Unable to reach the NVIDIA API.',
      statusCode: 502,
    };
  }
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates: string[] = [fenced?.[1] ?? trimmed];

  const firstBrace = candidates[0].indexOf('{');
  const lastBrace = candidates[0].lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(candidates[0].slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

function toNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export async function generateExecutiveInsights(state: EcosystemState): Promise<{
  report?: AiInsightReport;
  error?: string;
  statusCode?: number;
}> {
  const runningCampaigns = state.campaigns.filter((c) => c.status === 'Running');
  const qualifiedLeads = state.leads.filter((l) => l.stage === 'Qualified' || l.stage === 'Won');
  const totalPipeline = state.leads
    .filter((l) => l.stage !== 'Lost' && l.stage !== 'Won')
    .reduce((acc, l) => acc + l.dealValue, 0);

  const telemetry = `Analyze the following live enterprise telemetry for PLAYBEAT DIGITAL (PRIVATE) LIMITED ("PLAYBEAT GLOBAL ECOSYSTEM") and return concise executive intelligence:
- Available Cash USD: $${state.wallet.usd.toFixed(2)}
- Points Balance: ${state.points.balance} pts
- Active Leads in CRM sample: ${state.leads.length} (Qualified/Won: ${qualifiedLeads.length}, Open Pipeline Value: $${totalPipeline})
- Running Campaigns: ${runningCampaigns.map((c) => `${c.name} (${c.region}, reply rate ${c.replyRate}%, ROI ${c.roiPct}%)`).join('; ')}
- WhatsApp Hub: ${state.waCounters.sent} sent, ${state.waCounters.delivered} delivered, ${state.waCounters.replies} replies
- Infrastructure Nodes: ${state.devices.filter((d) => d.status === 'online').length}/${state.devices.length} online`;

  const result = await callNvidia(
    [
      {
        role: 'system',
        content:
          'You are the chief financial and growth intelligence engine for PLAYBEAT GLOBAL ECOSYSTEM. Provide sharp, actionable, quantitative executive insights grounded strictly in the provided telemetry. Return ONLY compact JSON with keys: summary (string), leadQualityPct (number 0-100), campaignRoiPct (number), projectedGrowthPct (number), recommendations (array of {title, impact, module}).',
      },
      { role: 'user', content: telemetry },
    ],
    { jsonMode: true, maxTokens: 8192, reasoningBudget: 4096 }
  );

  if (result.error || !result.text) {
    return { error: result.error || 'NVIDIA returned an empty response.', statusCode: result.statusCode || 502 };
  }

  const parsed = extractJsonObject(result.text);
  if (!parsed) {
    return { error: 'NVIDIA returned an unparsable executive report.', statusCode: 502 };
  }

  const recommendations = Array.isArray(parsed.recommendations)
    ? parsed.recommendations
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => ({
          title: String(item.title ?? 'Recommendation'),
          impact: String(item.impact ?? ''),
          module: String(item.module ?? 'CRM'),
        }))
    : [];

  return {
    report: {
      summary: String(parsed.summary ?? ''),
      leadQualityPct: toNumber(parsed.leadQualityPct),
      campaignRoiPct: toNumber(parsed.campaignRoiPct),
      projectedGrowthPct: toNumber(parsed.projectedGrowthPct),
      recommendations,
      generatedAt: new Date().toISOString(),
    },
  };
}

export async function scoreAndEnrichLead(lead: Lead): Promise<{
  score?: number;
  rationale?: string;
  nextAction?: string;
  error?: string;
  statusCode?: number;
}> {
  const result = await callNvidia(
    [
      {
        role: 'system',
        content:
          'Score B2B lead quality (1-100) and suggest one concrete next sales action. Return ONLY compact JSON with keys: score (integer), rationale (string), nextAction (string).',
      },
      {
        role: 'user',
        content: `Evaluate this B2B lead for PlayBeat Global Ecosystem:
Name: ${lead.name}
Company: ${lead.company}
Country: ${lead.country}
Industry: ${lead.industry}
Stage: ${lead.stage}
Deal Value: $${lead.dealValue}
WhatsApp Verified: ${lead.whatsappVerified}
Notes: ${lead.notes}`,
      },
    ],
    { jsonMode: true, maxTokens: 4096, reasoningBudget: 2048 }
  );

  if (result.error || !result.text) {
    return { error: result.error || 'AI lead scoring failed.', statusCode: result.statusCode || 502 };
  }

  const parsed = extractJsonObject(result.text);
  if (!parsed) {
    return { error: 'AI lead scoring returned an unparsable response.', statusCode: 502 };
  }

  return {
    score: Math.max(1, Math.min(100, toNumber(parsed.score, lead.score))),
    rationale: String(parsed.rationale ?? ''),
    nextAction: String(parsed.nextAction ?? ''),
  };
}

export async function draftWhatsAppReply(
  contactName: string,
  company: string,
  recentMessages: Array<{ direction: string; text: string }>
): Promise<{ reply?: string; error?: string; statusCode?: number }> {
  const transcript = recentMessages
    .slice(-6)
    .map((m) => `${m.direction === 'in' ? contactName : 'PlayBeat Agent'}: ${m.text}`)
    .join('\n');

  const result = await callNvidia(
    [
      {
        role: 'system',
        content:
          'You represent PlayBeat Digital (Private) Limited. Keep WhatsApp replies under 45 words, helpful, concrete, and ready to send without placeholders. Return only the reply text.',
      },
      {
        role: 'user',
        content: `Draft a crisp, professional WhatsApp Business reply to ${contactName} (${company}) based on this conversation:\n${transcript}`,
      },
    ],
    { maxTokens: 2048, reasoningBudget: 1024 }
  );

  if (result.error || !result.text) {
    return { error: result.error || 'AI reply drafting failed.', statusCode: result.statusCode || 502 };
  }

  return { reply: result.text };
}
