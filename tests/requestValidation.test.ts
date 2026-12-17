import { describe, expect, it } from 'vitest';
import {
  parseCampaign,
  parseCreateLead,
  parseLeadUpdate,
  parsePointsAction,
  parsePositiveId,
  parseSettingsPatch,
  parseTrade,
  parseWalletTransaction,
  parseWhatsAppMessage,
} from '../server/requestValidation.ts';

describe('request validation', () => {
  it('accepts wallet transactions with a default destination and rejects numeric strings', () => {
    expect(parseWalletTransaction({ kind: 'deposit', amount: 25 })).toEqual({
      ok: true,
      value: { kind: 'deposit', amount: 25, destination: 'Primary Account' },
    });
    expect(parseWalletTransaction({ kind: 'deposit', amount: '25' }).ok).toBe(false);
    expect(parseWalletTransaction({ kind: 'deposit', amount: Number.POSITIVE_INFINITY }).ok).toBe(false);
    expect(parseWalletTransaction({ kind: 'deposit', amount: 0.001 }).ok).toBe(false);
    expect(parseWalletTransaction([]).ok).toBe(false);
    expect(parseWalletTransaction({ kind: 'unknown', amount: 25 }).ok).toBe(false);
    expect(parseWalletTransaction({ kind: 'deposit', amount: 25, destination: ' '.repeat(121) }).ok).toBe(false);
  });

  it('rejects unsupported trade symbols, unsafe totals, and non-positive prices', () => {
    expect(parseTrade({ side: 'sell', symbol: 'ETH', quantity: 0.5, unitPrice: 100 }).ok).toBe(true);
    expect(parseTrade({ side: 'buy', symbol: 'DOGE', quantity: 1, unitPrice: 1 }).ok).toBe(false);
    expect(parseTrade({ side: 'hold', symbol: 'BTC', quantity: 1, unitPrice: 1 }).ok).toBe(false);
    expect(parseTrade({ side: 'buy', symbol: 'BTC', quantity: 0, unitPrice: 1 }).ok).toBe(false);
    expect(parseTrade({ side: 'buy', symbol: 'BTC', quantity: 1, unitPrice: 0 }).ok).toBe(false);
    expect(parseTrade({ side: 'buy', symbol: 'BTC', quantity: 1_000_001, unitPrice: 1_000_000 }).ok).toBe(false);
    expect(parseTrade({ side: 'buy', symbol: 'BTC', quantity: 0.000001, unitPrice: 1 }).ok).toBe(false);
    expect(parseTrade(null).ok).toBe(false);
  });

  it('trims validated lead values and prevents updates with no supported fields', () => {
    expect(parseCreateLead({ name: ' Ada ', email: 'ada@example.com', stage: 'Qualified' })).toEqual({
      ok: true,
      value: { name: 'Ada', email: 'ada@example.com', stage: 'Qualified' },
    });
    expect(parseCreateLead({ name: 'Ada', email: 'not-an-email' }).ok).toBe(false);
    expect(parseCreateLead({ name: 'Ada', score: 101 }).ok).toBe(false);
    expect(parseLeadUpdate({ id: 5, createdAt: '2026-01-01' }).ok).toBe(false);
    expect(parseCreateLead({ name: '' }).ok).toBe(false);
    expect(parseCreateLead({ name: 'A'.repeat(121) }).ok).toBe(false);
    expect(parseLeadUpdate({
      name: ' Ada ',
      stage: 'Won',
      score: 0,
      dealValue: 0,
      enriched: false,
      whatsappVerified: true,
      website: 'https://example.com',
      source: 'manual',
    })).toEqual({
      ok: true,
      value: {
        name: 'Ada',
        stage: 'Won',
        score: 0,
        dealValue: 0,
        enriched: false,
        whatsappVerified: true,
        website: 'https://example.com',
        source: 'manual',
      },
    });
    expect(parseLeadUpdate({ stage: 'invalid' }).ok).toBe(false);
    expect(parseLeadUpdate({ notes: 12 }).ok).toBe(false);
  });

  it('accepts valid campaigns and rejects unsupported channels', () => {
    expect(parseCampaign({ name: ' Spring ', region: ' EU ' })).toEqual({
      ok: true,
      value: { name: 'Spring', industry: 'Fintech', region: 'EU' },
    });
    expect(parseCampaign({ name: 'Spring', channel: 'WhatsApp' }).ok).toBe(true);
    expect(parseCampaign({ name: 'Spring', channel: 'SMS' }).ok).toBe(false);
    expect(parseCampaign({ name: 'Spring', industry: 42 }).ok).toBe(false);
    expect(parseCampaign({ name: ' ' }).ok).toBe(false);
  });

  it('validates WhatsApp and points payloads without coercing types', () => {
    expect(parseWhatsAppMessage({ chatId: 3, text: ' Hello ' })).toEqual({
      ok: true,
      value: { chatId: 3, text: 'Hello' },
    });
    expect(parseWhatsAppMessage({ chatId: '3', text: 'Hello' }).ok).toBe(false);
    expect(parseWhatsAppMessage({ chatId: 0, text: 'Hello' }).ok).toBe(false);
    expect(parseWhatsAppMessage({ chatId: 3, text: '' }).ok).toBe(false);
    expect(parseWhatsAppMessage({ chatId: 3, text: 'x'.repeat(4097) }).ok).toBe(false);
    expect(parsePointsAction({ action: 'invalid', points: 2 }).ok).toBe(false);
    expect(parsePointsAction({ action: 'redeem', points: 2.5 }).ok).toBe(false);
    expect(parsePointsAction({ action: 'redeem', points: 1_000_001 }).ok).toBe(false);
    expect(parsePointsAction({ action: 'earn', points: 10, creditWallet: 'true' }).ok).toBe(false);
    expect(parsePointsAction({
      action: 'convert',
      points: 100,
      reason: ' Sale ',
      rewardName: ' Credit ',
      creditWallet: false,
    })).toEqual({
      ok: true,
      value: {
        action: 'convert',
        points: 100,
        reason: 'Sale',
        rewardName: 'Credit',
        creditWallet: false,
      },
    });
  });

  it('allows supported settings only and validates hostnames', () => {
    expect(parseSettingsPatch({ domain: ' Example.COM ', twoFactorRequired: true })).toEqual({
      ok: true,
      value: { domain: 'example.com', twoFactorRequired: true },
    });
    expect(parseSettingsPatch({ domain: 'https://example.com' }).ok).toBe(false);
    expect(parseSettingsPatch({ domain: 'bad..example.com' }).ok).toBe(false);
    expect(parseSettingsPatch({ organization: '' }).ok).toBe(false);
    expect(parseSettingsPatch({ plan: 'Unlimited' }).ok).toBe(false);
    expect(parseSettingsPatch({ baseCurrency: 'BTC' }).ok).toBe(false);
    expect(parseSettingsPatch({ amlAutoScreening: 'yes' }).ok).toBe(false);
    expect(parseSettingsPatch({ unknownSetting: true }).ok).toBe(false);
    expect(parseSettingsPatch({
      organization: 'Workspace',
      plan: 'Growth Scale',
      baseCurrency: 'EUR',
      amlAutoScreening: false,
    }).ok).toBe(true);
  });

  it('accepts only positive decimal identifiers', () => {
    expect(parsePositiveId('42')).toBe(42);
    expect(parsePositiveId('0')).toBeNull();
    expect(parsePositiveId('1.5')).toBeNull();
    expect(parsePositiveId('1e3')).toBeNull();
    expect(parsePositiveId('01')).toBeNull();
    expect(parsePositiveId('999999999999999999999')).toBeNull();
  });
});
