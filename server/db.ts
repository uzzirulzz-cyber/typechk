import fs from 'fs';
import path from 'path';
import type {
  AssetSymbol,
  EcosystemState,
  Lead,
  LeadStage,
  TradeAssetSymbol,
} from '../src/types.ts';
import { isNeonConfigured, loadNeonState, saveNeonState } from './neon.ts';
import { isMongoConfigured, loadMongoState, saveMongoState } from './mongo.ts';

const DATA_DIR = process.env.PLAYBEAT_DATA_DIR
  ? path.resolve(process.env.PLAYBEAT_DATA_DIR)
  : process.env.VERCEL
    ? path.join('/tmp', 'playbeat-data')
    : path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'playbeat-db.json');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEcosystemState(value: unknown): value is EcosystemState {
  if (!isRecord(value) || !isRecord(value.wallet) || !isRecord(value.points)) return false;
  if (!isRecord(value.wallet.assets) || !isRecord(value.waCounters) || !isRecord(value.settings)) {
    return false;
  }
  if (!isRecord(value.revenueSeries)) return false;

  const arrays = [
    value.leads,
    value.txs,
    value.campaigns,
    value.chats,
    value.automationRules,
    value.audits,
    value.sessions,
    value.devices,
    value.notifications,
    value.points.ledger,
    value.revenueSeries.daily,
    value.revenueSeries.weekly,
    value.revenueSeries.monthly,
  ];
  return (
    Number.isFinite(value.wallet.usd) &&
    Object.values(value.wallet.assets).every(
      (balance) => typeof balance === 'number' && Number.isFinite(balance)
    ) &&
    Number.isFinite(value.points.balance) &&
    Number.isFinite(value.points.pending) &&
    Number.isFinite(value.points.redeemed) &&
    arrays.every(Array.isArray) &&
    Number.isFinite(value.activeChat) &&
    isRecord(value.waCounters) &&
    Number.isFinite(value.waCounters.sent) &&
    Number.isFinite(value.waCounters.delivered) &&
    Number.isFinite(value.waCounters.replies)
  );
}

function parseStoredState(raw: string, source: string): EcosystemState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${source} contains invalid JSON.`, { cause: error });
  }
  if (!isEcosystemState(parsed)) {
    throw new Error(`${source} does not match the workspace state structure.`);
  }
  return parsed;
}

export const INITIAL_MARKET_PRICES: Record<AssetSymbol, number> = {
  BTC: 0,
  ETH: 0,
  SOL: 0,
  XRP: 0,
  BNB: 0,
  USDT: 1.0,
};

function createDefaultState(): EcosystemState {
  return {
    wallet: {
      usd: 0,
      assets: {
        BTC: 0,
        ETH: 0,
        USDT: 0,
        SOL: 0,
        XRP: 0,
        BNB: 0,
      },
    },
    points: {
      balance: 0,
      pending: 0,
      redeemed: 0,
      ledger: [],
    },
    leads: [],
    txs: [],
    campaigns: [],
    chats: [],
    activeChat: 0,
    waCounters: {
      sent: 0,
      delivered: 0,
      replies: 0,
    },
    automationRules: [
      {
        key: 'leadscore',
        name: 'AI Lead Scoring',
        description: 'Score CRM leads on demand using live Gemini intelligence.',
        trigger: 'On-Demand · LeadPulse21',
        enabled: false,
        runsToday: 0,
      },
      {
        key: 'whatsapp',
        name: 'WhatsApp Business Gateway',
        description: 'Routes verified WABA conversations synced from Cloudflare D1.',
        trigger: 'Webhook · Meta Cloud API',
        enabled: false,
        runsToday: 0,
      },
      {
        key: 'report',
        name: 'AI Executive Digest',
        description: 'Generate live financial & CRM analysis from verified workspace state.',
        trigger: 'On-Demand · Analytics',
        enabled: false,
        runsToday: 0,
      },
    ],
    audits: [],
    sessions: [],
    devices: [],
    notifications: [],
    settings: {
      organization: 'PLAYBEAT DIGITAL (PRIVATE) LIMITED',
      domain: 'playbeat.digital',
      plan: 'Enterprise Global',
      baseCurrency: 'USD',
      twoFactorRequired: true,
      amlAutoScreening: true,
      baseLeadCount: 0,
      baseVerifiedCount: 0,
      baseQualifiedCount: 0,
      baseActiveCampaigns: 0,
      baseRevenue30d: 0,
    },
    revenueSeries: {
      daily: [],
      weekly: [],
      monthly: [],
    },
  };
}

function ensureDbDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

async function getWorkerDb(): Promise<D1DatabaseLike | null> {
  if (process.env.CLOUDFLARE_WORKER !== 'true') return null;
  const { env } = await import('cloudflare:workers');
  return env.DB;
}

export async function loadDb(): Promise<EcosystemState> {
  // MongoDB Atlas is the central source of truth.
  if (isMongoConfigured()) {
    const mongoState = await loadMongoState();
    if (mongoState) return mongoState;
    const initial = createDefaultState();
    await saveMongoState(initial);
    return initial;
  }

  // Neon Postgres is the central source of truth.
  if (isNeonConfigured()) {
    const neonState = await loadNeonState();
    if (neonState) return neonState;
    const initial = createDefaultState();
    await saveNeonState(initial);
    return initial;
  }

  const workerDb = await getWorkerDb();
  if (workerDb) {
    const row = await workerDb
      .prepare('SELECT state FROM ecosystem_state WHERE id = ?')
      .bind('workspace')
      .first<{ state: string }>();
    if (row?.state) {
      return parseStoredState(row.state, 'Cloudflare D1 workspace state');
    }
    const initial = createDefaultState();
    await saveDb(initial);
    return initial;
  }

  ensureDbDir();
  let raw: string;
  try {
    raw = fs.readFileSync(DB_FILE, 'utf8');
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') {
      const initial = createDefaultState();
      await saveDb(initial);
      return initial;
    }
    throw error;
  }
  return parseStoredState(raw, `Workspace state file ${DB_FILE}`);
}

export async function saveDb(state: EcosystemState): Promise<EcosystemState> {
  // MongoDB Atlas is the central source of truth.
  if (isMongoConfigured()) {
    await saveMongoState(state);
    return state;
  }

  // Neon Postgres is the central source of truth.
  if (isNeonConfigured()) {
    await saveNeonState(state);
    return state;
  }

  const workerDb = await getWorkerDb();
  if (workerDb) {
    await workerDb
      .prepare(
        `INSERT INTO ecosystem_state (id, state, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`
      )
      .bind('workspace', JSON.stringify(state), new Date().toISOString())
      .run();
    return state;
  }

  ensureDbDir();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
  return state;
}

export async function resetDb(): Promise<EcosystemState> {
  const initial = createDefaultState();
  return saveDb(initial);
}

export function nowStamp(): string {
  return new Date().toISOString().slice(0, 16).replace('T', ' ');
}

export function appendAudit(
  state: EcosystemState,
  actor: string,
  action: string,
  severity: 'info' | 'warning' | 'critical' = 'info',
  ip = 'server'
) {
  state.audits.unshift({
    id: `AUD-${Date.now().toString().slice(-6)}`,
    time: nowStamp(),
    actor,
    action,
    ip,
    severity,
  });
  state.audits = state.audits.slice(0, 60);
}

export async function mutateWalletTransaction(
  kind: 'deposit' | 'withdraw' | 'transfer',
  amount: number,
  destination: string
): Promise<{ state: EcosystemState; error?: string }> {
  const state = await loadDb();
  if (!Number.isFinite(amount) || amount <= 0) {
    return { state, error: 'Enter a valid positive USD amount.' };
  }
  if ((kind === 'withdraw' || kind === 'transfer') && amount > state.wallet.usd) {
    return { state, error: 'Insufficient available USD balance.' };
  }

  if (kind === 'deposit') {
    state.wallet.usd = Number((state.wallet.usd + amount).toFixed(2));
  } else {
    state.wallet.usd = Number((state.wallet.usd - amount).toFixed(2));
  }

  const txId = `TX-${Date.now().toString().slice(-6)}`;
  state.txs.unshift({
    id: txId,
    type: kind,
    amount: Number(amount.toFixed(2)),
    asset: 'USD',
    note: `${kind === 'deposit' ? 'via' : 'to'} ${destination}`,
    status: 'completed',
    time: nowStamp(),
  });

  appendAudit(state, 'PlayBeat Admin', `Wallet ${kind} #${txId}: $${amount.toFixed(2)} USD (${destination})`);
  return { state: await saveDb(state) };
}

export async function mutateTrade(
  side: 'buy' | 'sell',
  symbol: TradeAssetSymbol,
  quantity: number,
  unitPrice: number
): Promise<{ state: EcosystemState; error?: string }> {
  const state = await loadDb();
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
    return { state, error: 'Invalid trade quantity or market quote.' };
  }

  const totalUsd = Number((quantity * unitPrice).toFixed(2));
  const currentHolding = state.wallet.assets[symbol] || 0;

  if (side === 'buy') {
    if (totalUsd > state.wallet.usd) {
      return { state, error: `Insufficient USD balance. Need $${totalUsd.toLocaleString()} USD.` };
    }
    state.wallet.usd = Number((state.wallet.usd - totalUsd).toFixed(2));
    state.wallet.assets[symbol] = Number((currentHolding + quantity).toFixed(6));
  } else {
    if (quantity > currentHolding) {
      return { state, error: `Insufficient ${symbol} holdings.` };
    }
    state.wallet.assets[symbol] = Number((currentHolding - quantity).toFixed(6));
    state.wallet.usd = Number((state.wallet.usd + totalUsd).toFixed(2));
  }

  const txId = `TX-${Date.now().toString().slice(-6)}`;
  state.txs.unshift({
    id: txId,
    type: 'trade',
    amount: totalUsd,
    asset: 'USD',
    note: `${side.toUpperCase()} ${quantity.toFixed(4)} ${symbol} @ $${unitPrice.toFixed(2)}`,
    status: 'completed',
    time: nowStamp(),
  });

  appendAudit(state, 'PlayBeat Admin', `Exchange order ${side.toUpperCase()} ${quantity.toFixed(4)} ${symbol} ($${totalUsd.toFixed(2)})`);
  return { state: await saveDb(state) };
}

export async function mutateCreateLead(
  payload: Partial<Lead>
): Promise<{ state: EcosystemState; lead: Lead }> {
  const state = await loadDb();
  const newLead: Lead = {
    id: Date.now(),
    ...(payload.externalId ? { externalId: String(payload.externalId) } : {}),
    name: String(payload.name || '').trim(),
    company: String(payload.company || '').trim(),
    email: String(payload.email || '').trim(),
    phone: String(payload.phone || '—').trim(),
    country: String(payload.country || 'Global').trim(),
    industry: String(payload.industry || 'Technology').trim(),
    stage: (payload.stage as LeadStage) || 'New',
    score: typeof payload.score === 'number' ? Math.max(0, Math.min(100, Math.round(payload.score))) : 0,
    dealValue: typeof payload.dealValue === 'number' ? Math.max(0, payload.dealValue) : 0,
    enriched: Boolean(payload.enriched),
    whatsappVerified: Boolean(payload.whatsappVerified),
    notes: String(payload.notes || '').trim(),
    followUp: String(payload.followUp || ''),
    createdAt: new Date().toISOString().slice(0, 10),
    ...(payload.website ? { website: String(payload.website) } : {}),
    ...(payload.source ? { source: String(payload.source) } : {}),
  };

  state.leads.unshift(newLead);
  appendAudit(state, 'PlayBeat Admin', `Lead created: ${newLead.name} (${newLead.company})`);
  return { state: await saveDb(state), lead: newLead };
}

export async function mutateUpdateLead(id: number, patch: Partial<Lead>): Promise<{ state: EcosystemState; error?: string }> {
  const state = await loadDb();
  const idx = state.leads.findIndex((l) => l.id === id);
  if (idx === -1) return { state, error: 'Lead not found.' };

  state.leads[idx] = {
    ...state.leads[idx],
    ...patch,
    id,
  };
  appendAudit(state, 'PlayBeat Admin', `Lead updated: ${state.leads[idx].name} -> ${state.leads[idx].stage}`);
  return { state: await saveDb(state) };
}

export async function mutateDeleteLead(id: number): Promise<EcosystemState> {
  const state = await loadDb();
  const target = state.leads.find((l) => l.id === id);
  state.leads = state.leads.filter((l) => l.id !== id);
  if (target) {
    appendAudit(state, 'PlayBeat Admin', `Lead removed: ${target.name} (${target.company})`, 'warning');
  }
  return saveDb(state);
}

export async function mutateCreateCampaign(payload: {
  name: string;
  industry: string;
  region: string;
  channel?: 'WhatsApp' | 'Multi-Channel' | 'Email + WhatsApp';
}): Promise<EcosystemState> {
  const state = await loadDb();
  const newCampaign = {
    id: Date.now(),
    name: payload.name.trim(),
    industry: payload.industry,
    region: payload.region,
    channel: payload.channel || 'WhatsApp',
    status: 'Running' as const,
    leads: state.leads.length,
    sent: 0,
    replyRate: 0,
    roiPct: 0,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  state.campaigns.unshift(newCampaign);
  appendAudit(state, 'PlayBeat Admin', `Campaign created: ${newCampaign.name} (${newCampaign.region})`);
  return saveDb(state);
}

export async function mutateToggleCampaign(id: number): Promise<EcosystemState> {
  const state = await loadDb();
  const c = state.campaigns.find((x) => x.id === id);
  if (c) {
    c.status = c.status === 'Running' ? 'Paused' : 'Running';
    appendAudit(state, 'PlayBeat Admin', `Campaign ${c.status.toLowerCase()}: ${c.name}`);
  }
  return saveDb(state);
}

export async function mutateWhatsAppMessage(chatId: number, text: string): Promise<{ state: EcosystemState; error?: string }> {
  const state = await loadDb();
  const chat = state.chats.find((c) => c.id === chatId);
  if (!chat) return { state, error: 'No verified WhatsApp conversation selected.' };

  const clean = text.trim();
  if (!clean) return { state, error: 'Message cannot be empty.' };

  const time = new Date().toTimeString().slice(0, 5);
  chat.msgs.push({
    id: `m-${Date.now()}`,
    direction: 'out',
    text: clean,
    time,
    status: 'delivered',
  });
  chat.unread = 0;
  state.activeChat = chatId;
  state.waCounters.sent += 1;
  state.waCounters.delivered += 1;

  return { state: await saveDb(state) };
}

export async function mutatePointsAction(
  action: 'earn' | 'redeem' | 'convert',
  payload: { points?: number; reason?: string; rewardName?: string; creditWallet?: boolean }
): Promise<{ state: EcosystemState; error?: string }> {
  const state = await loadDb();

  if (action === 'earn') {
    const pts = Math.max(1, Math.round(payload.points || 0));
    state.points.balance += pts;
    state.points.ledger.unshift({
      id: `PT-${Date.now().toString().slice(-6)}`,
      type: 'credit',
      pts,
      reason: payload.reason || 'Verified activity credit',
      time: nowStamp(),
      status: 'completed',
    });
    appendAudit(state, 'PlayBeat Admin', `Points credited: +${pts} pts (${payload.reason || 'Activity'})`);
    return { state: await saveDb(state) };
  }

  const pts = Math.max(1, Math.round(payload.points || 0));
  if (pts > state.points.balance) {
    return { state, error: `Insufficient points balance. Need ${pts.toLocaleString()} pts.` };
  }

  state.points.balance -= pts;
  state.points.redeemed += pts;

  if (action === 'convert') {
    const usd = Number((pts / 100).toFixed(2));
    state.wallet.usd = Number((state.wallet.usd + usd).toFixed(2));
    state.points.ledger.unshift({
      id: `PT-${Date.now().toString().slice(-6)}`,
      type: 'debit',
      pts: -pts,
      reason: `Converted ${pts.toLocaleString()} pts -> $${usd.toFixed(2)} USD`,
      time: nowStamp(),
      status: 'completed',
    });
    state.txs.unshift({
      id: `TX-${Date.now().toString().slice(-6)}`,
      type: 'points-convert',
      amount: usd,
      asset: 'USD',
      note: `Points conversion (${pts.toLocaleString()} pts)`,
      status: 'completed',
      time: nowStamp(),
    });
    appendAudit(state, 'PlayBeat Admin', `Converted ${pts.toLocaleString()} pts to $${usd.toFixed(2)} USD`);
    return { state: await saveDb(state) };
  }

  state.points.ledger.unshift({
    id: `PT-${Date.now().toString().slice(-6)}`,
    type: 'debit',
    pts: -pts,
    reason: `Redeemed: ${payload.rewardName || 'Settlement'}`,
    time: nowStamp(),
    status: 'completed',
  });
  appendAudit(state, 'PlayBeat Admin', `Points debited: ${pts.toLocaleString()} pts`);
  return { state: await saveDb(state) };
}
