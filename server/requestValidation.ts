import type { Lead, LeadStage, TradeAssetSymbol, WorkspaceSettings } from '../src/types.ts';

export type RequestValidation<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

type WalletTransactionKind = 'deposit' | 'withdraw' | 'transfer';
type TradeSide = 'buy' | 'sell';
type CampaignChannel = 'WhatsApp' | 'Multi-Channel' | 'Email + WhatsApp';
type PointsAction = 'earn' | 'redeem' | 'convert';

export interface WalletTransactionRequest {
  kind: WalletTransactionKind;
  amount: number;
  destination: string;
}

export interface TradeRequest {
  side: TradeSide;
  symbol: TradeAssetSymbol;
  quantity: number;
  unitPrice: number;
}

export interface CampaignRequest {
  name: string;
  industry: string;
  region: string;
  channel?: CampaignChannel;
}

export interface WhatsAppMessageRequest {
  chatId: number;
  text: string;
}

export interface PointsActionRequest {
  action: PointsAction;
  points: number;
  reason?: string;
  rewardName?: string;
  creditWallet?: boolean;
}

const LEAD_STAGES: readonly LeadStage[] = ['New', 'Contacted', 'Qualified', 'Proposal', 'Won', 'Lost'];
const TRADE_SYMBOLS: readonly TradeAssetSymbol[] = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB'];
const CAMPAIGN_CHANNELS: readonly CampaignChannel[] = [
  'WhatsApp',
  'Multi-Channel',
  'Email + WhatsApp',
];
const PLANS: readonly WorkspaceSettings['plan'][] = ['Enterprise Global', 'Growth Scale', 'Starter'];
const CURRENCIES: readonly WorkspaceSettings['baseCurrency'][] = ['USD', 'EUR', 'PKR'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid<T>(error: string): RequestValidation<T> {
  return { ok: false, error };
}

function valid<T>(value: T): RequestValidation<T> {
  return { ok: true, value };
}

function isBoundedString(value: unknown, maxLength: number, allowEmpty = true): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length <= maxLength &&
    (allowEmpty || value.trim().length > 0)
  );
}

function isFiniteNumberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isPositiveId(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function isMemberOf<T extends string>(value: unknown, members: readonly T[]): value is T {
  return typeof value === 'string' && members.some((member) => member === value);
}

export function parsePositiveId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return isPositiveId(id) ? id : null;
}

export function parseWalletTransaction(input: unknown): RequestValidation<WalletTransactionRequest> {
  if (!isRecord(input)) return invalid('Request body must be a JSON object.');
  if (input.kind !== 'deposit' && input.kind !== 'withdraw' && input.kind !== 'transfer') {
    return invalid('Invalid transaction type.');
  }
  if (!isFiniteNumberBetween(input.amount, 0.01, 1_000_000_000)) {
    return invalid('Amount must be at least 0.01 and no greater than 1,000,000,000.');
  }
  const destination = input.destination === undefined ? 'Primary Account' : input.destination;
  if (!isBoundedString(destination, 120, false)) {
    return invalid('Destination must be a non-empty string of at most 120 characters.');
  }
  return valid({ kind: input.kind, amount: input.amount, destination: destination.trim() });
}

export function parseTrade(input: unknown): RequestValidation<TradeRequest> {
  if (!isRecord(input)) return invalid('Request body must be a JSON object.');
  const side = input.side;
  const symbol = input.symbol;
  if (side !== 'buy' && side !== 'sell') {
    return invalid('Trade side must be buy or sell.');
  }
  if (!isMemberOf(symbol, TRADE_SYMBOLS)) {
    return invalid('Invalid trade asset symbol.');
  }
  if (!isFiniteNumberBetween(input.quantity, Number.MIN_VALUE, 1_000_000_000)) {
    return invalid('Quantity must be a finite positive number.');
  }
  if (!isFiniteNumberBetween(input.unitPrice, Number.MIN_VALUE, 1_000_000_000)) {
    return invalid('Unit price must be a finite positive number.');
  }
  if (input.quantity * input.unitPrice > 1_000_000_000_000) {
    return invalid('Trade total exceeds the supported limit.');
  }
  if (Number((input.quantity * input.unitPrice).toFixed(2)) < 0.01) {
    return invalid('Trade total must be at least 0.01.');
  }
  return valid({
    side,
    symbol,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
  });
}

function parseLeadFields(
  input: unknown,
  requireName: boolean
): RequestValidation<Partial<Lead>> {
  if (!isRecord(input)) return invalid('Request body must be a JSON object.');
  if (requireName && !isBoundedString(input.name, 120, false)) {
    return invalid('Lead name must be a non-empty string of at most 120 characters.');
  }

  const fields: Array<[keyof Lead, number]> = [
    ['name', 120],
    ['company', 160],
    ['email', 254],
    ['phone', 50],
    ['country', 100],
    ['industry', 120],
    ['notes', 2000],
    ['followUp', 120],
    ['externalId', 256],
    ['website', 2048],
    ['source', 120],
  ];
  const lead: Partial<Lead> = {};

  for (const [field, maxLength] of fields) {
    const value = input[field];
    if (value === undefined) continue;
    if (!isBoundedString(value, maxLength)) {
      return invalid(`${field} must be a string of at most ${maxLength} characters.`);
    }
    if (field === 'email' && value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
      return invalid('email must be a valid email address.');
    }
    if (field === 'name' && !value.trim()) return invalid('Lead name cannot be empty.');
    Object.assign(lead, { [field]: value.trim() });
  }

  if (input.stage !== undefined) {
    if (!isMemberOf(input.stage, LEAD_STAGES)) {
      return invalid('stage must be a valid lead pipeline stage.');
    }
    lead.stage = input.stage;
  }
  if (input.score !== undefined) {
    if (!isFiniteNumberBetween(input.score, 0, 100)) {
      return invalid('score must be a number between 0 and 100.');
    }
    lead.score = input.score;
  }
  if (input.dealValue !== undefined) {
    if (!isFiniteNumberBetween(input.dealValue, 0, 1_000_000_000_000)) {
      return invalid('dealValue must be a non-negative number within the supported limit.');
    }
    lead.dealValue = input.dealValue;
  }
  for (const field of ['enriched', 'whatsappVerified'] as const) {
    if (input[field] !== undefined) {
      if (typeof input[field] !== 'boolean') return invalid(`${field} must be a boolean.`);
      lead[field] = input[field];
    }
  }

  if (!requireName && Object.keys(lead).length === 0) {
    return invalid('At least one supported lead field is required.');
  }
  return valid(lead);
}

export function parseCreateLead(input: unknown): RequestValidation<Partial<Lead>> {
  return parseLeadFields(input, true);
}

export function parseLeadUpdate(input: unknown): RequestValidation<Partial<Lead>> {
  return parseLeadFields(input, false);
}

export function parseCampaign(input: unknown): RequestValidation<CampaignRequest> {
  if (!isRecord(input)) return invalid('Request body must be a JSON object.');
  const name = input.name;
  if (!isBoundedString(name, 120, false)) {
    return invalid('Campaign name must be a non-empty string of at most 120 characters.');
  }
  const industry = input.industry === undefined ? 'Fintech' : input.industry;
  const region = input.region === undefined ? 'Global' : input.region;
  if (!isBoundedString(industry, 120, false)) {
    return invalid('Industry must be a non-empty string of at most 120 characters.');
  }
  if (!isBoundedString(region, 120, false)) {
    return invalid('Region must be a non-empty string of at most 120 characters.');
  }
  if (input.channel !== undefined && !isMemberOf(input.channel, CAMPAIGN_CHANNELS)) {
    return invalid('Campaign channel is invalid.');
  }
  return valid({
    name: name.trim(),
    industry: industry.trim(),
    region: region.trim(),
    ...(input.channel ? { channel: input.channel } : {}),
  });
}

export function parseWhatsAppMessage(input: unknown): RequestValidation<WhatsAppMessageRequest> {
  if (!isRecord(input)) return invalid('Request body must be a JSON object.');
  if (!Number.isSafeInteger(input.chatId) || Number(input.chatId) <= 0) {
    return invalid('chatId must be a positive integer.');
  }
  if (!isBoundedString(input.text, 4096, false)) {
    return invalid('Message text must be non-empty and no longer than 4096 characters.');
  }
  return valid({ chatId: Number(input.chatId), text: input.text.trim() });
}

export function parsePointsAction(input: unknown): RequestValidation<PointsActionRequest> {
  if (!isRecord(input)) return invalid('Request body must be a JSON object.');
  const action = input.action;
  if (action !== 'earn' && action !== 'redeem' && action !== 'convert') {
    return invalid('Invalid points action.');
  }
  if (!Number.isSafeInteger(input.points) || Number(input.points) < 1 || Number(input.points) > 1_000_000) {
    return invalid('points must be a positive integer no greater than 1,000,000.');
  }
  for (const field of ['reason', 'rewardName'] as const) {
    if (input[field] !== undefined && !isBoundedString(input[field], field === 'reason' ? 300 : 120)) {
      return invalid(`${field} must be a string within the supported length.`);
    }
  }
  if (input.creditWallet !== undefined && typeof input.creditWallet !== 'boolean') {
    return invalid('creditWallet must be a boolean.');
  }
  return valid({
    action,
    points: Number(input.points),
    ...(typeof input.reason === 'string' ? { reason: input.reason.trim() } : {}),
    ...(typeof input.rewardName === 'string' ? { rewardName: input.rewardName.trim() } : {}),
    ...(typeof input.creditWallet === 'boolean' ? { creditWallet: input.creditWallet } : {}),
  });
}

export function parseSettingsPatch(
  input: unknown
): RequestValidation<Partial<WorkspaceSettings>> {
  if (!isRecord(input)) return invalid('Request body must be a JSON object.');
  const settings: Partial<WorkspaceSettings> = {};

  if (input.organization !== undefined) {
    if (!isBoundedString(input.organization, 160, false)) {
      return invalid('organization must be a non-empty string of at most 160 characters.');
    }
    settings.organization = input.organization.trim();
  }
  if (input.domain !== undefined) {
    if (
      !isBoundedString(input.domain, 253, false) ||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(input.domain.trim()) ||
      input.domain.includes('..')
    ) {
      return invalid('domain must be a valid hostname.');
    }
    settings.domain = input.domain.trim().toLowerCase();
  }
  if (input.plan !== undefined) {
    if (!isMemberOf(input.plan, PLANS)) {
      return invalid('plan is invalid.');
    }
    settings.plan = input.plan;
  }
  if (input.baseCurrency !== undefined) {
    if (!isMemberOf(input.baseCurrency, CURRENCIES)) {
      return invalid('baseCurrency is invalid.');
    }
    settings.baseCurrency = input.baseCurrency;
  }
  for (const field of ['twoFactorRequired', 'amlAutoScreening'] as const) {
    if (input[field] !== undefined) {
      if (typeof input[field] !== 'boolean') return invalid(`${field} must be a boolean.`);
      settings[field] = input[field];
    }
  }
  if (Object.keys(settings).length === 0) {
    return invalid('At least one supported setting is required.');
  }
  return valid(settings);
}
