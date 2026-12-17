// server/salesagent.ts — PlayBeat Sales Agent API routes (integrated into eco project)
// Provides: /api/leads, /api/queue, /api/payments, /api/catalog, /api/report, /api/cycle/*, /api/outreach/*, /api/replies/*, /api/quotes/*, /api/sales/*

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[]; success: boolean }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<{ success: boolean }>;
}

interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
  USDT_ADDRESS: string;
  SITE_URL: string;
  DAILY_SALES_TARGET: string;
  DAILY_REVENUE_TARGET: string;
  MONTHLY_REVENUE_TARGET: string;
  MONTHLY_TX_TARGET: string;
  DAILY_OUTREACH_CAP: string;
  DAILY_NEW_LEADS_TARGET: string;
  SENDER_CHANNEL?: string;
  SENDER_FROM?: string;
  SENDER_NAME?: string;
  SENDER_ADDRESS?: string;
  RESEND_API_KEY?: string;
  TRONGRID_API_KEY?: string;
  OWNER_EMAIL?: string;
}

type Product = {
  sku: string; name: string; category: string; tier: string; outcome: string;
  price: number | null; floor: number | null; delivery: string; support: string; license: string;
};

const LEVEL = { CLAIMED: 0, LOGGED: 1, OWNER: 2, VERIFIED: 3 } as const;
const LEVEL_NAME = ['C0 claimed', 'C1 logged', 'C2 owner-confirmed', 'C3 externally verified'];
const DISCOUNT_LIMIT: Record<string, number> = { Basic: 10, Professional: 12, Enterprise: 15 };
const USDT_TRC20_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

let CATALOG: Product[] = [];
let catalogLoaded = false;

async function loadCatalog(env: Env): Promise<Product[]> {
  if (catalogLoaded) return CATALOG;
  try {
    // Try to load from R2 or use embedded fallback
    const response = await fetch('https://raw.githubusercontent.com/playbeat-digital/catalog/main/catalog.json');
    if (response.ok) {
      CATALOG = await response.json();
    } else {
      throw new Error('Failed to fetch catalog');
    }
  } catch {
    // Fallback embedded catalog (minimal)
    CATALOG = [
      { sku: 'PB-SVC-BW-CORP', name: 'Premium Corporate Business Website', category: 'Business Websites', tier: 'Basic', outcome: 'A conversion-engineered authority website that turns executive brand trust into qualified inbound leads.', price: 1400, floor: 850, delivery: '10–14 Days', support: '30d defect fix', license: 'Cloud (Cloudflare/Vercel) — managed deploy' },
      { sku: 'PB-SVC-BW-CMS', name: 'Enterprise Company Website + Admin CMS', category: 'Business Websites', tier: 'Professional', outcome: 'A conversion-engineered authority website with full admin CMS for content control.', price: 2800, floor: 1700, delivery: '14–21 Days', support: '90d + config help', license: 'Cloud (Cloudflare/Vercel) — managed deploy' },
      { sku: 'PB-SVC-RE-PORTAL', name: 'Real Estate Listing Portal + Admin', category: 'Real Estate', tier: 'Enterprise', outcome: 'Complete listing portal with agent dashboards, lead capture, and CRM sync.', price: 5200, floor: 3200, delivery: '21–30 Days', support: 'SLA + priority', license: 'Cloud (Cloudflare/Vercel) — managed deploy' },
      { sku: 'PB-SVC-FIN-DASH', name: 'Fintech Dashboard + Compliance', category: 'Fintech', tier: 'Enterprise', outcome: 'Regulatory-grade dashboard with KYC/AML screening, transaction monitoring, and audit trails.', price: 7900, floor: 4800, delivery: '30–45 Days', support: 'SLA + priority', license: 'Cloud (Cloudflare/Vercel) — managed deploy' },
    ];
  }
  catalogLoaded = true;
  return CATALOG;
}

const bySku = (s: string) => CATALOG.find(p => p.sku === s);

const nowIso = () => new Date().toISOString();
const dayOf = (d = new Date()) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => { const d = new Date(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString(); };
const uid = (p: string) => `${p}-${crypto.randomUUID().slice(0, 8)}`;
const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && v !== undefined && v !== '' ? n : d; };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o, null, 2), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' } });
const bad = (msg: string, status = 400, extra: object = {}) => json({ error: msg, ...extra }, status);
function safeEq(a: string, b: string) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }
// Express-compatible: works when mounted via app.get/post (req.headers is a
// plain object, body is pre-parsed into req.body). The standalone sales-agent
// worker uses the fetch-API variants elsewhere; this copy is Express-only.
function authed(req: any, env: Env) {
  const h: string = req?.headers?.authorization || req?.headers?.Authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  return !!env?.ADMIN_TOKEN && safeEq(t, env.ADMIN_TOKEN);
}
async function body<T = any>(req: any): Promise<T> {
  try {
    if (req?.body !== undefined) return req.body as T;
    if (typeof req?.json === 'function') return (await req.json()) as T;
    return {} as T;
  } catch {
    return {} as T;
  }
}

async function log(env: Env, type: string, ref: string | null, level: number, detail: unknown) {
  await env.DB.prepare('INSERT INTO events (ts,day,type,ref,confirm_level,detail) VALUES (?,?,?,?,?,?)')
    .bind(nowIso(), dayOf(), type, ref, level, typeof detail === 'string' ? detail : JSON.stringify(detail)).run();
}
async function scalar(env: Env, sql: string, ...b: any[]): Promise<number> {
  const r = await env.DB.prepare(sql).bind(...b).first<{ n: number }>(); return Number(r?.n ?? 0);
}

// ---- Scoring (evidence-gated) ----
const MAXP = { need: 30, authority: 25, budget: 25, timing: 20 } as const;
type Comp = { points: number; evidence?: string };
function scoreLead(lead: any, input: Record<keyof typeof MAXP, Comp>) {
  const warnings: string[] = []; const detail: any = {}; let total = 0;
  for (const k of Object.keys(MAXP) as (keyof typeof MAXP)[]) {
    let p = Math.max(0, Math.min(MAXP[k], Number(input?.[k]?.points ?? 0)));
    const ev = input?.[k]?.evidence || '';
    if (p > 0 && !/^https?:\/\//i.test(ev)) { warnings.push(`${k}: ${p} pts dropped to 0 — no evidence URL`); p = 0; }
    if (k === 'authority' && p > 15 && !lead.decision_name) { warnings.push('authority capped at 15 — no NAMED decision-maker on lead'); p = 15; }
    detail[k] = { points: p, evidence: ev }; total += p;
  }
  const stage = total >= 80 ? 'Priority' : total >= 60 ? 'Qualified' : total >= 40 ? 'Nurture' : 'Archive';
  return { total, stage, detail, warnings };
}

function firstName(lead: any) { return lead.decision_name ? String(lead.decision_name).split(' ')[0] : 'there'; }
function senderBlock(env: Env) { const n = env.SENDER_NAME || 'PlayBeat Digital'; return n === 'PlayBeat Digital' ? 'PlayBeat Digital · playbeat.digital' : `${n}, PlayBeat Digital · playbeat.digital`; }
function footer(env: Env) { return `\n\n—\n${env.SENDER_ADDRESS ? env.SENDER_ADDRESS + '\n' : ''}If this isn't relevant, reply STOP and I won't contact you again.`; }
function buildDraft(env: Env, lead: any, kind: 'first' | 'fu1' | 'fu2') {
  const p = bySku(lead.primary_sku);
  if (!p) return { error: `primary_sku '${lead.primary_sku}' not in catalog` };
  if (!lead.observation || String(lead.observation).trim().length < 20) return { error: 'lead has no verified specific observation (playbook rule 1)' };
  const name = firstName(lead); const obs = String(lead.observation).trim().replace(/\.$/, '');
  const benefit = p.outcome.replace(/\.$/, '');
  let subject = '', text = '';
  if (kind === 'first') {
    subject = `${lead.business}: ${p.category.toLowerCase()} idea`;
    text = `Hello ${name},\n\nI came across ${lead.business} — ${obs}.\n\nWe build ready-to-deploy ${p.category.toLowerCase()} systems. For example, ${p.name}: ${benefit}. Delivery is ${p.delivery} end to end.\n\nWorth a 15-minute walkthrough? I can show the exact workflow on your use case.\n\n${senderBlock(env)}`;
  } else if (kind === 'fu1') {
    subject = `Re: ${lead.business}: ${p.category.toLowerCase()} idea`;
    text = `Hello ${name},\n\nQuick addition: I can send a one-page outline of how ${p.name} would map to ${lead.business}. No reply needed if the timing's off — I'll close the loop.\n\n${senderBlock(env)}`;
  } else {
    subject = `Re: ${lead.business}: ${p.category.toLowerCase()} idea`;
    text = `Hello ${name},\n\nLast note from me — if this isn't a priority this quarter I'll leave it here. If it ever moves up the list, ${p.name} takes ${p.delivery} end to end.\n\nGood luck with the year ahead.\n\n${senderBlock(env)}`;
  }
  return { subject, body: text + footer(env), sku: p.sku };
}

async function buildQueue(env: Env) {
  const cap = num(env.DAILY_OUTREACH_CAP, 40); const day = dayOf();
  const already = await scalar(env, 'SELECT COUNT(*) n FROM outreach WHERE substr(created_at,1,10)=?', day);
  let room = Math.max(0, cap - already); const out = { drafted: 0, skipped: [] as any[] };
  const leads = await env.DB.prepare(
    `SELECT * FROM leads WHERE score>=60 AND do_not_contact=0 AND stage IN ('Qualified','Priority','Researched')
     AND id NOT IN (SELECT lead_id FROM outreach WHERE kind='first') ORDER BY score DESC LIMIT ?`).bind(room).all<any>();
  for (const l of leads.results) {
    if (room <= 0) break;
    const d: any = buildDraft(env, l, 'first');
    if (d.error) { out.skipped.push({ lead: l.id, reason: d.error }); continue; }
    await env.DB.prepare('INSERT INTO outreach (id,lead_id,kind,channel,subject,body,status,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(uid('OUT'), l.id, 'first', l.email ? 'email' : 'manual', d.subject, d.body, 'draft', nowIso()).run();
    out.drafted++; room--;
  }
  // follow-ups: day 4 (fu1) and day 10 (fu2) after first send
  const due = await env.DB.prepare(
    `SELECT l.*, (SELECT MIN(sent_at) FROM outreach o WHERE o.lead_id=l.id AND o.kind='first' AND o.status='sent') first_sent,
            (SELECT COUNT(*) FROM outreach o WHERE o.lead_id=l.id AND o.kind='fu1') has_fu1,
            (SELECT COUNT(*) FROM outreach o WHERE o.lead_id=l.id AND o.kind='fu2') has_fu2
     FROM leads l WHERE l.stage='Contacted' AND l.do_not_contact=0 AND l.last_replied IS NULL`).all<any>();
  for (const l of due.results) {
    if (!l.first_sent) continue;
    const age = (Date.now() - new Date(l.first_sent).getTime()) / 86400000;
    const kind = !l.has_fu1 && age >= 4 ? 'fu1' : (l.has_fu1 && !l.has_fu2 && age >= 10 ? 'fu2' : null);
    if (!kind) continue;
    const d: any = buildDraft(env, l, kind as any); if (d.error) continue;
    await env.DB.prepare('INSERT INTO outreach (id,lead_id,kind,channel,subject,body,status,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(uid('OUT'), l.id, kind, l.email ? 'email' : 'manual', d.subject, d.body, 'draft', nowIso()).run();
    out.drafted++;
  }
  await log(env, 'queue_built', null, LEVEL.LOGGED, out);
  return out;
}

async function sendApproved(env: Env) {
  const res = { sent: 0, failed: 0, manual_pending: 0, reason: '' };
  const cap = num(env.DAILY_OUTREACH_CAP, 40);
  const sentToday = await scalar(env, 'SELECT COUNT(*) n FROM outreach WHERE status=\'sent\' AND substr(sent_at,1,10)=?', dayOf());
  const rows = await env.DB.prepare(
    `SELECT o.*, l.email, l.do_not_contact FROM outreach o JOIN leads l ON l.id=o.lead_id WHERE o.status='approved' ORDER BY o.approved_at LIMIT ?`)
    .bind(Math.max(0, cap - sentToday)).all<any>();
  if (env.SENDER_CHANNEL !== 'resend' || !env.RESEND_API_KEY || !env.SENDER_FROM) {
    res.manual_pending = rows.results.length; res.reason = 'no sender channel configured — owner sends approved drafts manually then POST /api/outreach/:id/mark-sent';
    return res;
  }
  for (const o of rows.results) {
    if (o.do_not_contact || !o.email) { await env.DB.prepare('UPDATE outreach SET status=\'failed\', error=? WHERE id=?').bind(o.do_not_contact ? 'do_not_contact' : 'no email on lead', o.id).run(); res.failed++; continue; }
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: env.SENDER_FROM, to: [o.email], subject: o.subject, text: o.body }),
      });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok || !j.id) throw new Error(`provider ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
      await markSent(env, o.id, LEVEL.VERIFIED, j.id); res.sent++;
    } catch (e: any) {
      await env.DB.prepare('UPDATE outreach SET status=\'failed\', error=? WHERE id=?').bind(String(e.message || e), o.id).run(); res.failed++;
    }
  }
  return res;
}
async function markSent(env: Env, outreachId: string, level: number, ref: string | null) {
  const o = await env.DB.prepare('SELECT * FROM outreach WHERE id=?').bind(outreachId).first<any>(); if (!o) return false;
  const t = nowIso();
  await env.DB.prepare('UPDATE outreach SET status=\'sent\', sent_at=?, confirm_level=?, provider_ref=? WHERE id=?').bind(t, level, ref, outreachId).run();
  if (o.kind === 'first') await env.DB.prepare('UPDATE leads SET stage=\'Contacted\', last_contacted=? WHERE id=? AND stage IN (\'Researched\',\'Qualified\',\'Priority\',\'New prospect\')').bind(t, o.lead_id).run();
  else await env.DB.prepare('UPDATE leads SET last_contacted=? WHERE id=?').bind(t, o.lead_id).run();
  await log(env, 'outreach_sent', outreachId, level, { lead: o.lead_id, kind: o.kind, provider_ref: ref });
  return true;
}

async function makeQuote(env: Env, b: any) {
  const lead = await env.DB.prepare('SELECT * FROM leads WHERE id=?').bind(b.lead_id).first<any>();
  if (!lead) return { error: 'lead not found' };
  if (lead.do_not_contact) return { error: 'lead is do_not_contact' };
  const p = bySku(b.sku); if (!p || !p.price || !p.floor) return { error: 'unknown sku' };
  const d = Number(b.discount_pct || 0);
  if (d < 0) return { error: 'negative discount' };
  const limit = DISCOUNT_LIMIT[p.tier] ?? 0; const price = Math.round(p.price * (1 - d / 100) * 100) / 100;
  const breaches: string[] = [];
  if (d > limit) breaches.push(`discount ${d}% exceeds ${p.tier} limit ${limit}%`);
  if (price < p.floor) breaches.push(`price $${price} below floor $${p.floor}`);
  if (breaches.length && !String(b.override_ref || '').trim()) return { error: 'blocked by pricing rules — owner approval reference required (override_ref)', breaches };
  const day = dayOf().replace(/-/g, '');
  const seq = (await scalar(env, 'SELECT COUNT(*) n FROM quotes WHERE reference LIKE ?', `PB-${day}-%`)) + 1;
  const ref = `PB-${day}-${String(seq).padStart(3, '0')}`; const id = uid('Q');
  await env.DB.prepare('INSERT INTO quotes (id,lead_id,sku,list_price,discount_pct,price,floor,override_ref,reference,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(id, lead.id, p.sku, p.price, d, price, p.floor, b.override_ref || null, ref, nowIso()).run();
  await log(env, 'quote_issued', id, LEVEL.LOGGED, { sku: p.sku, price, ref, override: b.override_ref || null });
  return {
    quote_id: id, reference: ref, sku: p.sku, product: p.name, price_usd: price, delivery: p.delivery, support: p.support,
    payment: { network: 'TRON (TRC-20) ONLY', token: 'USDT', address: env.USDT_ADDRESS, send_exactly: price.toFixed(2), reference: ref },
    note: 'Quote is a draft until the owner sends it; mark sent via POST /api/quotes/:id/sent.', breaches,
  };
}

const hexBytes = (h: string) => new Uint8Array(h.match(/.{2}/g)!.map(x => parseInt(x, 16)));
const toHex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
async function sha256(b: Uint8Array) { return new Uint8Array(await crypto.subtle.digest('SHA-256', b as unknown as BufferSource)); }
async function tronAddr(raw: string): Promise<string> {
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(raw)) return raw;
  let h = raw.replace(/^0x/i, '').toLowerCase(); if (h.length === 40) h = '41' + h;
  const payload = hexBytes(h); const chk = (await sha256(await sha256(payload))).slice(0, 4);
  const full = new Uint8Array([...payload, ...chk]); let n = BigInt('0x' + toHex(full)); let s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  return s;
}
type Verdict = { state: 'verified' | 'pending' | 'rejected' | 'error'; detail: string; amount?: number };
async function verifyUsdt(env: Env, txid: string, expected: number): Promise<Verdict> {
  if (!/^[0-9a-fA-F]{64}$/.test(txid)) return { state: 'rejected', detail: 'txid is not a 64-hex TRON transaction hash' };
  const hdr: Record<string, string> = { 'content-type': 'application/json' }; if (env.TRONGRID_API_KEY) hdr['TRON-PRO-API-KEY'] = env.TRONGRID_API_KEY;
  try {
    const solid: any = await (await fetch('https://api.trongrid.io/walletsolidity/gettransactioninfobyid', { method: 'POST', headers: hdr, body: JSON.stringify({ value: txid }) })).json();
    if (!solid || !solid.id) {
      const fresh: any = await (await fetch('https://api.trongrid.io/wallet/gettransactioninfobyid', { method: 'POST', headers: hdr, body: JSON.stringify({ value: txid }) })).json();
      return { state: 'pending', detail: fresh?.id ? 'tx seen on chain, not yet solidified (waiting for finality)' : 'tx not found yet' };
    }
    if (solid.receipt?.result && solid.receipt.result !== 'SUCCESS') return { state: 'rejected', detail: `execution status ${solid.receipt.result}` };
    const ev: any = await (await fetch(`https://api.trongrid.io/v1/transactions/${txid}/events`, { headers: hdr })).json();
    const events: any[] = ev?.data || [];
    const hit = events.find(e => e.event_name === 'Transfer' && e.contract_address && [USDT_TRC20_CONTRACT].includes(e.contract_address));
    if (!hit) return { state: 'rejected', detail: 'no USDT (official contract) Transfer event in this tx — wrong token or not a token transfer' };
    const to = await tronAddr(String(hit.result?.to ?? hit.result?.['1'] ?? ''));
    if (to !== env.USDT_ADDRESS) return { state: 'rejected', detail: `recipient ${to} is not the PlayBeat wallet` };
    const micro = BigInt(hit.result?.value ?? hit.result?.['2'] ?? '0'); const amount = Number(micro) / 1e6;
    if (micro !== BigInt(Math.round(expected * 1e6))) return { state: 'rejected', detail: `amount ${amount} ≠ invoiced ${expected.toFixed(2)}`, amount };
    return { state: 'verified', detail: 'official USDT-TRC20 transfer to PlayBeat wallet, exact amount, SUCCESS, solidified', amount };
  } catch (e: any) { return { state: 'error', detail: `explorer unreachable: ${e.message || e}` }; }
}
async function checkPayment(env: Env, paymentId: string) {
  const pay = await env.DB.prepare('SELECT * FROM payments WHERE id=?').bind(paymentId).first<any>();
  if (!pay || pay.status === 'verified') return pay;
  const v = await verifyUsdt(env, pay.txid, pay.amount_expected); const t = nowIso();
  if (v.state === 'verified') {
    await env.DB.prepare('UPDATE payments SET status=\'verified\', confirm_level=3, amount_onchain=?, detail=?, checked_at=?, verified_at=? WHERE id=?').bind(v.amount, v.detail, t, t, pay.id).run();
    const q = await env.DB.prepare('SELECT * FROM quotes WHERE id=?').bind(pay.quote_id).first<any>();
    await env.DB.prepare('INSERT OR IGNORE INTO sales (id,lead_id,quote_id,payment_id,sku,amount,txid,registered_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(uid('SALE'), q.lead_id, q.id, pay.id, q.sku, v.amount, pay.txid, t).run();
    await env.DB.prepare('UPDATE quotes SET status=\'accepted\' WHERE id=?').bind(q.id).run();
    await env.DB.prepare('UPDATE leads SET stage=\'Delivery in progress\' WHERE id=?').bind(q.lead_id).run();
    await log(env, 'sale_confirmed', pay.id, LEVEL.VERIFIED, { txid: pay.txid, amount: v.amount, sku: q.sku });
  } else if (v.state === 'rejected') {
    await env.DB.prepare('UPDATE payments SET status=\'rejected\', amount_onchain=?, detail=?, checked_at=? WHERE id=?').bind(v.amount ?? null, v.detail, t, pay.id).run();
    await log(env, 'payment_rejected', pay.id, LEVEL.VERIFIED, v.detail);
  } else await env.DB.prepare('UPDATE payments SET detail=?, checked_at=? WHERE id=?').bind(v.detail, t, pay.id).run();
  return env.DB.prepare('SELECT * FROM payments WHERE id=?').bind(paymentId).first<any>();
}
async function checkPendingPayments(env: Env) {
  const rows = await env.DB.prepare('SELECT id FROM payments WHERE status=\'pending\' AND txid IS NOT NULL').all<{ id: string }>();
  for (const r of rows.results) await checkPayment(env, r.id);
  return rows.results.length;
}

// ---- Daily cycle + report ----
async function siteCheck(env: Env) {
  try { const r = await fetch(env.SITE_URL, { method: 'GET' }); await log(env, 'site_check', env.SITE_URL, r.ok ? LEVEL.VERIFIED : LEVEL.LOGGED, `HTTP ${r.status}`); return r.status; }
  catch (e: any) { await log(env, 'site_check', env.SITE_URL, LEVEL.LOGGED, `FAILED ${e.message}`); return 0; }
}
async function morningCycle(env: Env) {
  const site = await siteCheck(env); const queue = await buildQueue(env); const send = await sendApproved(env);
  await log(env, 'cycle_morning', null, LEVEL.LOGGED, { site, queue, send }); return { site, queue, send };
}
async function eveningCycle(env: Env) {
  const send = await sendApproved(env); const pay = await checkPendingPayments(env);
  const rep = await buildReport(env, dayOf());
  await env.DB.prepare('INSERT OR REPLACE INTO reports (day,markdown,json,created_at) VALUES (?,?,?,?)').bind(rep.day, rep.markdown, JSON.stringify(rep.data), nowIso()).run();
  await log(env, 'cycle_evening', null, LEVEL.LOGGED, { send, payments_checked: pay });
  if (env.OWNER_EMAIL && env.RESEND_API_KEY && env.SENDER_FROM) {
    await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.SENDER_FROM, to: [env.OWNER_EMAIL], subject: `PlayBeat daily sales report ${rep.day}`, text: rep.markdown }) }).catch(() => {});
  }
  return rep;
}

type Task = { block: string; key: string; title: string; target: number; actual: number; level: number; note?: string };
const pct = (a: number, t: number) => (t <= 0 ? (a > 0 ? 100 : 100) : Math.min(100, Math.round((a / t) * 100)));
const lv = (n: number) => LEVEL_NAME[n];

async function buildReport(env: Env, day: string) {
  const q = (sql: string, ...b: any[]) => scalar(env, sql, ...b);
  const month = day.slice(0, 7);
  const salesTarget = num(env.DAILY_SALES_TARGET, 3), revTarget = num(env.DAILY_REVENUE_TARGET, 1000);
  const cap = num(env.DAILY_OUTREACH_CAP, 40), leadTarget = num(env.DAILY_NEW_LEADS_TARGET, 10);

  const newLeads = await q('SELECT COUNT(*) n FROM leads WHERE substr(created_at,1,10)=?', day);
  const newLeadsEvid = await q('SELECT COUNT(*) n FROM leads WHERE substr(created_at,1,10)=? AND source_urls LIKE \'http%\'', day);
  const totalLeads = await q('SELECT COUNT(*) n FROM leads');
  const qualified = await q('SELECT COUNT(*) n FROM leads WHERE score>=60 AND stage NOT IN (\'Archive\')');
  const priority = await q('SELECT COUNT(*) n FROM leads WHERE score>=80');
  const nurture = await q('SELECT COUNT(*) n FROM leads WHERE score BETWEEN 40 AND 59');
  const pipelineValue = await q('SELECT COALESCE(SUM(expected_value),0) n FROM leads WHERE score>=60 AND stage!=\'Archive\'');
  const drafted = await q('SELECT COUNT(*) n FROM outreach WHERE substr(created_at,1,10)=?', day);
  const approved = await q('SELECT COUNT(*) n FROM outreach WHERE substr(approved_at,1,10)=?', day);
  const pendingApproval = await q('SELECT COUNT(*) n FROM outreach WHERE status=\'draft\'');
  const sent3 = await q('SELECT COUNT(*) n FROM outreach WHERE status=\'sent\' AND substr(sent_at,1,10)=? AND confirm_level=3', day);
  const sent2 = await q('SELECT COUNT(*) n FROM outreach WHERE status=\'sent\' AND substr(sent_at,1,10)=? AND confirm_level=2', day);
  const replies = await q('SELECT COUNT(*) n FROM replies WHERE substr(received_at,1,10)=?', day);
  const repliesHandled = await q('SELECT COUNT(*) n FROM replies WHERE substr(received_at,1,10)=? AND handled=1', day);
  const interested = await q('SELECT COUNT(*) n FROM replies WHERE substr(received_at,1,10)=? AND interest=\'interested\'', day);
  const demos = await q('SELECT COUNT(*) n FROM leads WHERE stage IN (\'Demonstration scheduled\',\'Demo completed\')');
  const proposals = await q('SELECT COUNT(*) n FROM quotes WHERE status IN (\'sent\',\'accepted\') AND substr(sent_at,1,10)=?', day);
  const negotiating = await q('SELECT COUNT(*) n FROM leads WHERE stage=\'Negotiation\'');
  const salesToday = await q('SELECT COUNT(*) n FROM sales WHERE substr(registered_at,1,10)=?', day);
  const revToday = await q('SELECT COALESCE(SUM(amount),0) n FROM sales WHERE substr(registered_at,1,10)=?', day);
  const salesMtd = await q('SELECT COUNT(*) n FROM sales WHERE substr(registered_at,1,7)=?', month);
  const revMtd = await q('SELECT COALESCE(SUM(amount),0) n FROM sales WHERE substr(registered_at,1,7)=?', month);
  const pendingPay = await q('SELECT COUNT(*) n FROM payments WHERE status=\'pending\'');
  const invoicedOpen = await q('SELECT COALESCE(SUM(price),0) n FROM quotes WHERE status IN (\'issued\',\'sent\') AND id NOT IN (SELECT quote_id FROM payments)');
  const pendingPayVal = await q('SELECT COALESCE(SUM(amount_expected),0) n FROM payments WHERE status=\'pending\'');
  const rejectedPay = await q('SELECT COUNT(*) n FROM payments WHERE status=\'rejected\' AND substr(created_at,1,10)=?', day);
  const pendingDeliv = await q('SELECT COUNT(*) n FROM sales WHERE delivery_status!=\'delivered\'');
  const delivered = await q('SELECT COUNT(*) n FROM sales WHERE substr(delivered_at,1,10)=?', day);
  const siteOk = await q('SELECT COUNT(*) n FROM events WHERE day=? AND type=\'site_check\' AND confirm_level=3 AND detail=\'HTTP 200\'', day);
  const needsResearch = await env.DB.prepare('SELECT id,business FROM leads WHERE score>=60 AND do_not_contact=0 AND (observation IS NULL OR length(observation)<20) LIMIT 20').all<any>();
  const unverifiedObs = await q('SELECT COUNT(*) n FROM leads WHERE observation_verified=0 AND observation IS NOT NULL AND length(observation)>=20 AND id NOT IN (SELECT lead_id FROM outreach WHERE status=\'sent\')');
  const unevidenced = await q('SELECT COUNT(*) n FROM leads WHERE score>=60 AND score_detail IS NULL');
  const txs = await env.DB.prepare('SELECT s.txid, s.amount, s.sku, s.registered_at FROM sales s WHERE substr(s.registered_at,1,10)=?').bind(day).all<any>();
  const sold = await env.DB.prepare('SELECT sku, COUNT(*) c, SUM(amount) a FROM sales WHERE substr(registered_at,1,10)=? GROUP BY sku').bind(day).all<any>();
  const queueDue = await q('SELECT COUNT(*) n FROM leads WHERE score>=60 AND do_not_contact=0 AND observation IS NOT NULL AND length(observation)>=20 AND id NOT IN (SELECT lead_id FROM outreach WHERE kind=\'first\')');

  const tasks: Task[] = [
    { block: 'Morning', key: 'catalog_live', title: 'Storefront availability check', target: 1, actual: siteOk ? 1 : 0, level: siteOk ? 3 : 0, note: siteOk ? 'HTTP 200 recorded by cron' : 'no HTTP 200 check recorded today' },
    { block: 'Morning', key: 'queue_built', title: 'Outreach drafts prepared from Qualified queue', target: Math.min(cap, queueDue + drafted), actual: drafted, level: 1 },
    { block: 'Midday', key: 'new_leads', title: 'New researched leads added (with source URL)', target: leadTarget, actual: newLeadsEvid, level: newLeads ? 1 : 0, note: newLeads > newLeadsEvid ? `${newLeads - newLeadsEvid} added without source URL (not counted)` : undefined },
    { block: 'Midday', key: 'drafts_approved', title: 'Drafts approved by owner', target: Math.min(cap, pendingApproval + approved), actual: approved, level: 2 },
    { block: 'Midday', key: 'outreach_sent', title: 'Outreach sent (provider-verified = C3, owner-marked = C2)', target: Math.min(cap, approved + sent3 + sent2), actual: sent3 + sent2, level: sent3 ? 3 : sent2 ? 2 : 0, note: `${sent3} provider-verified · ${sent2} owner-marked` },
    { block: 'Afternoon', key: 'replies_handled', title: 'Replies answered/triaged (SLA 4h)', target: replies, actual: repliesHandled, level: 2 },
    { block: 'Afternoon', key: 'proposals', title: 'Quotations sent (floors + discount limits enforced)', target: interested, actual: proposals, level: 2 },
    { block: 'Evening', key: 'payments_checked', title: 'Pending USDT payments resolved on-chain', target: pendingPay + salesToday + rejectedPay, actual: salesToday + rejectedPay, level: 3 },
    { block: 'Evening', key: 'report', title: 'Daily report generated from CRM state', target: 1, actual: 1, level: 1 },
  ];
  const targets = [
    { name: 'Confirmed sales today', target: salesTarget, actual: salesToday, unit: 'sales', level: 3 },
    { name: 'Verified revenue today', target: revTarget, actual: revToday, unit: 'USDT', level: 3 },
    { name: 'Month-to-date revenue', target: num(env.MONTHLY_REVENUE_TARGET, 30000), actual: revMtd, unit: 'USDT', level: 3 },
    { name: 'Month-to-date transactions', target: num(env.MONTHLY_TX_TARGET, 90), actual: salesMtd, unit: 'tx', level: 3 },
  ];
  const taskScore = Math.round(tasks.reduce((a, t) => a + pct(t.actual, t.target), 0) / tasks.length);
  const bar = (p: number) => '█'.repeat(Math.round(p / 10)) + '░'.repeat(10 - Math.round(p / 10));
  const T = (t: Task) => `| ${t.block} | ${t.title} | ${t.actual}/${t.target} | ${pct(t.actual, t.target)}% | ${lv(t.level)} |${t.note ? ' ' + t.note : ''}`;
  const md = `# PLAYBEAT DIGITAL — DAILY SALES REPORT
**Date:** ${day} · generated by the sales-agent Worker from live CRM state · confirm levels: C0 claimed · C1 logged · C2 owner-confirmed · C3 externally verified

## Target completion (verified level only)
| Target | Actual | Goal | Completion |
|---|---|---|---|
${targets.map(t => `| ${t.name} | ${t.actual}${t.unit === 'USDT' ? ' USDT' : ''} | ${t.target} | ${bar(pct(t.actual, t.target))} ${pct(t.actual, t.target)}% (${lv(t.level)}) |`).join('\n')}

**Daily task completion: ${taskScore}%** ${bar(taskScore)}

| Block | Task | Done/Goal | % | Confirm level | Note |
|---|---|---|---|---|---|
${tasks.map(T).join('\n')}

## Daily report (20 fields)
| # | Field | Value | Confirm |
|---|---|---|---|
| 1 | Assets audited | Baseline $58,450 estimate (catalog) · storefront ${siteOk ? 'HTTP 200 verified today' : 'NOT verified today'} | ${siteOk ? 'C3' : 'C0'} |
| 2 | Products cataloged | ${CATALOG.length} SKUs in agent catalog (floors + discount limits enforced in code) | C1 |
| 3 | New buyers identified | ${newLeads} added today (${newLeadsEvid} with source URL) · CRM total ${totalLeads} | C1 |
| 4 | Qualified leads (≥60) | ${qualified} · Priority 80+: ${priority} · Nurture: ${nurture} · pipeline value $${pipelineValue.toFixed(0)} (expected, not revenue) | C1 |
| 5 | Outreach sent | ${sent3 + sent2} (${sent3} provider-verified, ${sent2} owner-marked) · drafts awaiting approval: ${pendingApproval} | C${sent3 ? 3 : sent2 ? 2 : 1} |
| 6 | Responses received | ${replies} (${interested} interested, ${repliesHandled} handled) | C2 |
| 7 | Demonstrations | ${demos} in pipeline | C1 |
| 8 | Proposals submitted | ${proposals} | C2 |
| 9 | Negotiations active | ${negotiating} | C1 |
| 10 | Confirmed sales | **${salesToday}** (MTD ${salesMtd}) | C3 |
| 11 | USDT received | **$${revToday.toFixed(2)}** · MTD $${revMtd.toFixed(2)} · invoiced-open $${invoicedOpen.toFixed(2)} · pending-on-chain $${pendingPayVal.toFixed(2)} | C3 |
| 12 | Transaction hashes | ${txs.results.length ? txs.results.map((x: any) => `\`${x.txid}\` ($${x.amount})`).join('; ') : 'none'} | ${txs.results.length ? 'C3' : '—'} |
| 13 | Products sold | ${sold.results.length ? sold.results.map((x: any) => `${x.sku} ×${x.c} ($${x.a})`).join(', ') : 'none'} | C3 |
| 14 | Customers onboarded | ${salesToday} | C3 |
| 15 | Solutions delivered | ${delivered} | C2 |
| 16 | Outstanding payments | ${pendingPay} awaiting finality ($${pendingPayVal.toFixed(2)}); not counted as revenue | C1 |
| 17 | Pending deliveries | ${pendingDeliv} | C1 |
| 18 | Lost opportunities | ${await q('SELECT COUNT(*) n FROM leads WHERE stage=\'Archive\'')} archived · ${rejectedPay} payment(s) rejected today | C1 |
| 19 | Problems | ${[
    !siteOk ? 'storefront HTTP 200 not recorded today' : '',
    needsResearch.results.length ? `${needsResearch.results.length} qualified lead(s) lack a verified observation — cannot draft (${needsResearch.results.map((x: any) => x.business).join(', ')})` : '',
    unevidenced ? `${unevidenced} qualified score(s) have no evidence breakdown — re-score via POST /api/leads/:id/score` : '',
    unverifiedObs ? `${unverifiedObs} lead observation(s) not owner-verified — spot-check before approving` : '',
    env.SENDER_CHANNEL !== 'resend' ? 'no automated sender channel — approved drafts need manual sending + /mark-sent' : '',
    rejectedPay ? `${rejectedPay} payment(s) rejected (wrong amount/token/recipient)` : '',
  ].filter(Boolean).join(' · ') || 'none'} | C1 |
| 20 | Tomorrow's priorities | ${[
    pendingApproval ? `approve ${pendingApproval} pending draft(s)` : '',
    queueDue ? `${queueDue} qualified lead(s) ready to draft` : '',
    newLeadsEvid < leadTarget ? `research ${leadTarget - newLeadsEvid} more leads with source URLs` : '',
    pendingPay ? `watch ${pendingPay} payment(s) for finality` : '',
  ].filter(Boolean).join(' · ') || 'maintain cadence'} | — |

**Targets: ${salesTarget} sales / $${revTarget} — ACTUAL: ${salesToday} sales / $${revToday.toFixed(2)} verified. GAP: ${Math.max(0, salesTarget - salesToday)} sale(s) / $${Math.max(0, revTarget - revToday).toFixed(2)}.**

*Revenue truth: only explorer-verified (C3) USDT counts. Received $${revToday.toFixed(2)} · invoiced-open $${invoicedOpen.toFixed(2)} · pending $${pendingPayVal.toFixed(2)}.*
`;
  return { day, markdown: md, data: { day, taskScore, tasks, targets } };
}

// ---- HTTP API routes for sales agent ----
export async function registerSalesAgentRoutes(app: any, env: Env) {
  await loadCatalog(env); // load catalog on startup

  // Health
  app.get('/api/sales/health', async (_req: any, res: any) => res.json({ ok: true, ts: nowIso() }));

  // Leads
  app.post('/api/sales/leads', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const b: any = await body(req); const items = Array.isArray(b) ? b : [b]; const ids: string[] = [];
    for (const l of items) {
      if (!l.business) continue; if (l.primary_sku && !bySku(l.primary_sku)) return res.status(400).json({ error: `unknown sku ${l.primary_sku}` });
      const id = l.id || uid('PB-L');
      await env.DB.prepare(`INSERT OR REPLACE INTO leads (id,business,industry,country,website,channel,email,decision_name,decision_role,primary_sku,observation,source_urls,expected_value,stage,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,COALESCE((SELECT created_at FROM leads WHERE id=?),?))`)
        .bind(id, l.business, l.industry || null, l.country || null, l.website || null, l.channel || null, l.email || null, l.decision_name || null, l.decision_role || null,
          l.primary_sku || null, l.observation || null, l.source_urls || null, l.expected_value || 0, 'Researched', id, nowIso()).run();
      ids.push(id);
    }
    await log(env, 'leads_upserted', null, LEVEL.LOGGED, ids); return res.json({ ids });
  });

  app.get('/api/sales/leads', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    return res.json((await env.DB.prepare('SELECT * FROM leads ORDER BY score DESC').all()).results);
  });

  app.post('/api/sales/leads/:id/score', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const lead = await env.DB.prepare('SELECT * FROM leads WHERE id=?').bind(req.params.id).first<any>();
    if (!lead) return res.status(404).json({ error: 'not found' });
    const r = scoreLead(lead, await body(req));
    await env.DB.prepare('UPDATE leads SET score=?, score_detail=?, stage=? WHERE id=? AND stage IN (\'New prospect\',\'Researched\',\'Qualified\',\'Priority\',\'Nurture\',\'Archive\')').bind(r.total, JSON.stringify(r.detail), r.stage, lead.id).run();
    await log(env, 'lead_scored', lead.id, LEVEL.LOGGED, r); return res.json(r);
  });

  app.post('/api/sales/leads/:id/verify-observation', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    await env.DB.prepare('UPDATE leads SET observation_verified=1 WHERE id=?').bind(req.params.id).run();
    await log(env, 'observation_verified', req.params.id, LEVEL.OWNER, ''); return res.json({ ok: true });
  });

  app.post('/api/sales/leads/:id/opt-out', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    await env.DB.prepare('UPDATE leads SET do_not_contact=1, stage=\'Archive\' WHERE id=?').bind(req.params.id).run();
    await env.DB.prepare('UPDATE outreach SET status=\'rejected\' WHERE lead_id=? AND status IN (\'draft\',\'approved\')').bind(req.params.id).run();
    await log(env, 'opt_out', req.params.id, LEVEL.OWNER, 'do_not_contact set'); return res.json({ ok: true });
  });

  // Outreach queue
  app.get('/api/sales/queue', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    return res.json((await env.DB.prepare('SELECT o.*, l.business, l.score, l.observation_verified FROM outreach o JOIN leads l ON l.id=o.lead_id WHERE o.status IN (\'draft\',\'approved\') ORDER BY l.score DESC').all()).results);
  });

  app.post('/api/sales/outreach/:id/approve', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const o = await env.DB.prepare('SELECT * FROM outreach WHERE id=?').bind(req.params.id).first<any>();
    if (!o) return res.status(404).json({ error: 'not found' });
    const b: any = await body(req); if (b.body) await env.DB.prepare('UPDATE outreach SET body=? WHERE id=?').bind(b.body, o.id).run();
    await env.DB.prepare('UPDATE outreach SET status=\'approved\', approved_at=?, confirm_level=2 WHERE id=? AND status=\'draft\'').bind(nowIso(), o.id).run();
    await log(env, 'outreach_approved', o.id, LEVEL.OWNER, ''); return res.json({ ok: true });
  });

  app.post('/api/sales/outreach/:id/reject', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    await env.DB.prepare('UPDATE outreach SET status=\'rejected\' WHERE id=?').bind(req.params.id).run();
    return res.json({ ok: true });
  });

  app.post('/api/sales/outreach/:id/mark-sent', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const o = await env.DB.prepare('SELECT * FROM outreach WHERE id=?').bind(req.params.id).first<any>();
    if (!o) return res.status(404).json({ error: 'not found' });
    if (o.status !== 'approved') return res.status(400).json({ error: 'only approved drafts can be marked sent' });
    await markSent(env, o.id, LEVEL.OWNER, null); return res.json({ ok: true });
  });

  // Replies
  app.post('/api/sales/replies', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const b: any = await body(req); if (!b.lead_id) return res.status(400).json({ error: 'lead_id required' });
    await env.DB.prepare('INSERT INTO replies (id,lead_id,received_at,summary,interest) VALUES (?,?,?,?,?)').bind(uid('RPL'), b.lead_id, nowIso(), b.summary || '', b.interest || 'unknown').run();
    await env.DB.prepare('UPDATE leads SET last_replied=?, stage=CASE WHEN ?=\'interested\' THEN \'Interested\' ELSE stage END WHERE id=?').bind(nowIso(), b.interest || '', b.lead_id).run();
    if (b.interest === 'opt_out') { await env.DB.prepare('UPDATE leads SET do_not_contact=1, stage=\'Archive\' WHERE id=?').bind(b.lead_id).run(); await env.DB.prepare('UPDATE outreach SET status=\'rejected\' WHERE lead_id=? AND status IN (\'draft\',\'approved\')').bind(b.lead_id).run(); }
    await log(env, 'reply_logged', b.lead_id, LEVEL.OWNER, b.interest || 'unknown'); return res.json({ ok: true });
  });

  app.post('/api/sales/replies/:id/handled', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    await env.DB.prepare('UPDATE replies SET handled=1 WHERE id=?').bind(req.params.id).run(); return res.json({ ok: true });
  });

  // Quotes
  app.post('/api/sales/quotes', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const r: any = await makeQuote(env, await body(req));
    return r.error ? res.status(422).json(r) : res.json(r);
  });

  app.post('/api/sales/quotes/:id/sent', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    await env.DB.prepare('UPDATE quotes SET status=\'sent\', sent_at=? WHERE id=? AND status=\'issued\'').bind(nowIso(), req.params.id).run();
    await env.DB.prepare('UPDATE leads SET stage=\'Payment pending\' WHERE id=(SELECT lead_id FROM quotes WHERE id=?)').bind(req.params.id).run();
    await log(env, 'quote_sent', req.params.id, LEVEL.OWNER, ''); return res.json({ ok: true });
  });

  // Payments
  app.post('/api/sales/payments', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const b: any = await body(req); const q = await env.DB.prepare('SELECT * FROM quotes WHERE reference=? OR id=?').bind(b.reference || '', b.quote_id || '').first<any>();
    if (!q) return res.status(404).json({ error: 'quote/reference not found' }); const txid = String(b.txid || '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(txid)) return res.status(400).json({ error: 'txid must be a 64-hex TRON hash — screenshots are never proof' });
    try { await env.DB.prepare('INSERT INTO payments (id,quote_id,reference,txid,amount_expected,created_at) VALUES (?,?,?,?,?,?)').bind(uid('PAY'), q.id, q.reference, txid, q.price, nowIso()).run(); }
    catch { return res.status(409).json({ error: 'this txid is already registered against a payment' }); }
    const row = await env.DB.prepare('SELECT id FROM payments WHERE txid=?').bind(txid).first<any>();
    await log(env, 'payment_claimed', row.id, LEVEL.CLAIMED, { txid, reference: q.reference }); return res.json(await checkPayment(env, row.id));
  });

  app.get('/api/sales/payments', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    return res.json((await env.DB.prepare('SELECT * FROM payments ORDER BY created_at DESC').all()).results);
  });

  // Sales delivery
  app.post('/api/sales/sales/:id/delivery', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const b: any = await body(req); const st = ['started', 'in_progress', 'delivered'].includes(b.status) ? b.status : 'in_progress';
    await env.DB.prepare('UPDATE sales SET delivery_status=?, delivered_at=CASE WHEN ?=\'delivered\' THEN ? ELSE delivered_at END, owner_confirmed_delivery=CASE WHEN ?=\'delivered\' THEN 1 ELSE owner_confirmed_delivery END WHERE id=?').bind(st, st, nowIso(), st, req.params.id).run();
    if (st === 'delivered') await env.DB.prepare('UPDATE leads SET stage=\'Delivered\' WHERE id=(SELECT lead_id FROM sales WHERE id=?)').bind(req.params.id).run(); return res.json({ ok: true });
  });

  // Cycle + report
  app.post('/api/sales/cycle/morning', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    return res.json(await morningCycle(env));
  });

  app.post('/api/sales/cycle/evening', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const r = await eveningCycle(env); return res.json(r.data);
  });

  app.get('/api/sales/report', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    const day = req.query.date || dayOf(); const r = await buildReport(env, day);
    if (req.query.format === 'json') return res.json(r.data);
    return res.type('text/markdown; charset=utf-8').send(r.markdown);
  });

  app.get('/api/sales/catalog', async (req: any, res: any) => {
    if (!authed(req, env)) return res.status(401).json({ error: 'unauthorized' });
    return res.json(CATALOG);
  });
}

// Initialize sales agent tables in D1
export async function initSalesAgentTables(env: Env) {
  await loadCatalog(env);
  const stmts = [
    `CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY, business TEXT NOT NULL, industry TEXT, country TEXT, website TEXT, channel TEXT,
      email TEXT, decision_name TEXT, decision_role TEXT, primary_sku TEXT, score INTEGER DEFAULT 0,
      score_detail TEXT, stage TEXT DEFAULT 'New prospect', do_not_contact INTEGER DEFAULT 0,
      observation TEXT, observation_verified INTEGER DEFAULT 0, source_urls TEXT,
      expected_value REAL DEFAULT 0, last_contacted TEXT, last_replied TEXT, next_follow_up TEXT,
      notes TEXT, created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage, score DESC)`,
    `CREATE TABLE IF NOT EXISTS outreach (
      id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, kind TEXT NOT NULL, channel TEXT, subject TEXT, body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft', confirm_level INTEGER DEFAULT 0,
      provider_ref TEXT, error TEXT, created_at TEXT NOT NULL, approved_at TEXT, sent_at TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_outreach_status ON outreach(status)`,
    `CREATE TABLE IF NOT EXISTS replies (
      id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, received_at TEXT NOT NULL, summary TEXT,
      interest TEXT DEFAULT 'unknown', handled INTEGER DEFAULT 0, confirm_level INTEGER DEFAULT 2
    )`,
    `CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, sku TEXT NOT NULL,
      list_price REAL, discount_pct REAL DEFAULT 0, price REAL NOT NULL, floor REAL NOT NULL,
      override_ref TEXT, reference TEXT UNIQUE, status TEXT DEFAULT 'issued',
      created_at TEXT NOT NULL, sent_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY, quote_id TEXT NOT NULL, reference TEXT NOT NULL, txid TEXT UNIQUE,
      network TEXT DEFAULT 'TRON-TRC20', amount_expected REAL NOT NULL, amount_onchain REAL,
      status TEXT DEFAULT 'pending', confirm_level INTEGER DEFAULT 0,
      detail TEXT, created_at TEXT NOT NULL, checked_at TEXT, verified_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY, lead_id TEXT, quote_id TEXT, payment_id TEXT UNIQUE,
      sku TEXT, amount REAL, txid TEXT, registered_at TEXT NOT NULL,
      delivery_status TEXT DEFAULT 'started', delivered_at TEXT, owner_confirmed_delivery INTEGER DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, day TEXT NOT NULL, type TEXT NOT NULL, ref TEXT,
      confirm_level INTEGER DEFAULT 1, detail TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_events_day ON events(day, type)`,
    `CREATE TABLE IF NOT EXISTS reports (
      day TEXT PRIMARY KEY, markdown TEXT, json TEXT, created_at TEXT
    )`,
  ];
  for (const sql of stmts) {
    await env.DB.prepare(sql).run();
  }
}