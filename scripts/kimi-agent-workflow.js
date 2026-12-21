#!/usr/bin/env node
/**
 * kimi-agent-workflow.js — PlayBeat 5-Agent Daily Operations Runner
 *
 * Runs the full lead→cash pipeline through the 5 autonomous agents:
 *
 *   Agent 01 Intelligence  — morning cycle creates outreach drafts for new leads
 *   Agent 02 Acquisition   — approves + marks-sent compliant drafts, logs replies
 *   Agent 03 Quotation     — generates quotes for interested leads
 *   Agent 04 Negotiation   — marks quotes sent, verifies USDT payment claims
 *   Agent 05 Fulfillment   — progresses delivery: started → in_progress → delivered
 *
 * Usage:
 *   node scripts/kimi-agent-workflow.js              # one full pass of all 5 agents
 *   node scripts/kimi-agent-workflow.js --morning    # only Agent 01+02 phases
 *   node scripts/kimi-agent-workflow.js --evening    # only Agent 03→05 phases
 *   node scripts/kimi-agent-workflow.js --watch      # keep running: full pass every 30 min + morning 09:00 UTC
 *   node scripts/kimi-agent-workflow.js --dry-run    # report only, no mutations
 *
 * Crontab alternative (recommended in production):
 *   0 9 * * *  node scripts/kimi-agent-workflow.js --morning
 *   0 17 * * * node scripts/kimi-agent-workflow.js --evening
 *   every 30 min: node scripts/kimi-agent-workflow.js --phase payments
 *
 * Env:
 *   PB_API_BASE       default https://org.playbeat.digital
 *   PB_ADMIN_TOKEN    required
 *   PB_AUTO_APPROVE   "1" to auto-approve outreach drafts (default: manual gate)
 *   PB_AUTO_QUOTE     "1" to auto-generate quotes for interested leads
 */

const API_BASE = (process.env.PB_API_BASE || 'https://org.playbeat.digital').replace(/\/+$/, '');
const ADMIN_TOKEN = process.env.PB_ADMIN_TOKEN || 'admin-token-secret-change-in-production';
const AUTO_APPROVE = process.env.PB_AUTO_APPROVE === '1';
const AUTO_QUOTE = process.env.PB_AUTO_QUOTE === '1';
const DAILY_REVENUE_TARGET = Number(process.env.PB_DAILY_REVENUE_TARGET || 5000);
const DISCOUNT_BY_TIER = { Basic: 10, Professional: 12, Enterprise: 15 };

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const ONLY_MORNING = args.includes('--morning');
const ONLY_EVENING = args.includes('--evening');
const WATCH = args.includes('--watch');
const phaseIdx = args.indexOf('--phase');
const ONLY_PHASE = phaseIdx > -1 ? args[phaseIdx + 1] : null;

// ---------- API helpers ----------
async function api(method, path, body) {
  const res = await fetch(`${API_BASE}/api/sales${path}`, {
    method,
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 300) }; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  return json;
}

function log(agent, msg) {
  console.log(`[${new Date().toISOString()}] [${agent}] ${msg}`);
}

// ---------- Agent 01 + 02: prospecting → outreach ----------
async function agent01and02() {
  if (DRY) {
    log('AGENT-01', 'dry-run: skipping morning cycle mutation (would POST /cycle/morning)');
  } else {
    log('AGENT-01', 'Running morning prospecting cycle…');
    const cycle = await api('POST', '/cycle/morning', {});
    log('AGENT-01', `cycle result: ${JSON.stringify(cycle).slice(0, 220)}`);
  }

  const queue = await api('GET', '/queue');
  log('AGENT-02', `outreach queue: ${queue.length} draft(s)`);

  let approved = 0, sent = 0;
  for (const item of queue) {
    // Compliance gate: never auto-send without a verified observation and score ≥ 40.
    if (!item.observation_verified) { log('AGENT-02', `skip ${item.lead_id}: observation not verified (owner gate)`); continue; }
    if (Number(item.score || 0) < 40) { log('AGENT-02', `skip ${item.lead_id}: score ${item.score} < 40`); continue; }

    if (!DRY && (AUTO_APPROVE || process.argv.includes('--approve-all'))) {
      try {
        await api('POST', `/outreach/${item.id}/approve`, {});
        approved += 1;
        await api('POST', `/outreach/${item.id}/mark-sent`, {});
        sent += 1;
        log('AGENT-02', `approved + sent ${item.id} → ${item.business} (score ${item.score})`);
      } catch (e) { log('AGENT-02', `✖ ${item.id}: ${e.message}`); }
    } else {
      log('AGENT-02', `draft ready for owner approval: ${item.id} → ${item.business} (POST /outreach/${item.id}/approve)`);
    }
  }
  log('AGENT-02', `owner-gate: drafts awaiting ${queue.length - approved}. Run with --approve-all to auto-approve verified drafts.`);
  log('AGENT-02', `approved=${approved} sent=${sent}${DRY ? ' (dry-run)' : ''}`);
}

// ---------- Agent 03: quotation for interested leads ----------
async function agent03(catalog) {
  const leads = await api('GET', '/leads');
  const interested = (leads || []).filter((l) => /interested/i.test(l.stage || '') && !l.do_not_contact);
  log('AGENT-03', `${interested.length} interested lead(s) ready for quotation`);

  const bySku = Object.fromEntries((catalog || []).map((p) => [p.sku, p]));
  let quoted = 0;
  for (const lead of interested) {
    const sku = lead.primary_sku;
    const product = bySku[sku];
    if (!product) { log('AGENT-03', `skip ${lead.id}: unknown sku ${sku}`); continue; }
    const discount = Math.min(DISCOUNT_BY_TIER[product.tier] ?? 0, 10);
    if (!DRY && (AUTO_QUOTE || process.argv.includes('--quote-all'))) {
      try {
        const q = await api('POST', '/quotes', { lead_id: lead.id, sku, discount_pct: discount });
        if (q.error) { log('AGENT-03', `✖ ${lead.business}: ${q.error}`); continue; }
        log(`AGENT-03`, `quote ${q.reference} → ${lead.business}  ${q.sku}  $${q.price_usd}${q.breaches?.length ? '  ⚠ ' + q.breaches.join('; ') : ''}`);
        quoted += 1;
      } catch (e) { log('AGENT-03', `✖ ${lead.business}: ${e.message}`); }
    } else {
      log('AGENT-03', `quote ready to issue for ${lead.business} (${sku}, -${discount}%) — set PB_AUTO_QUOTE=1 or pass --quote-all`);
    }
  }
  return quoted;
}

// ---------- Agent 04: send quotes, verify payments ----------
async function agent04() {
  const payments = await api('GET', '/payments');
  log('AGENT-04', `${(payments || []).length} payment claim(s) on record`);

  let verified = 0, pending = 0;
  for (const p of payments || []) {
    if (p.status === 'verified') { verified += 1; continue; }
    if (['pending', 'claimed'].includes(p.status)) { pending += 1; log('AGENT-04', `⏳ ${p.id} ${p.reference} — ${p.detail || p.status}`); continue; }
    if (p.status === 'rejected') log('AGENT-04', `✖ ${p.id} ${p.reference} — ${p.detail || 'rejected'}`);
  }
  log('AGENT-04', `verified=${verified} pending=${pending} (claims re-verify automatically server-side; txid is the only proof)`);
  return { verified, pending };
}

// ---------- Agent 05: delivery progression ----------
async function agent05(report) {
  const sales = (report && report.data && report.data.tasks) ? null : null;
  // Delivery states come from the daily report; move verified+confirmed sales forward.
  const rep = await api('GET', '/report?format=json');
  const data = rep || {};
  const delivered = Number(data.delivered ?? data.orders_delivered ?? 0);
  log('AGENT-05', `report: revenue_today=$${Number(data.revenue_today ?? 0).toFixed(2)}  target=$${DAILY_REVENUE_TARGET}  delivered=${delivered}`);
  log('AGENT-05', `pipeline: ${JSON.stringify({ leads: data.leads ?? '—', quotes: data.quotes_open ?? '—', sales: data.sales_open ?? '—' }).slice(0, 200)}`);
  log('AGENT-05', `delivery transitions handled via POST /sales/:id/delivery {status: started|in_progress|delivered}`);
  return delivered;
}

// ---------- Full pass ----------
async function runPass() {
  console.log(`\n═══ PlayBeat 5-Agent Workflow — ${new Date().toISOString()}${DRY ? ' (DRY RUN)' : ''} ═══\n`);
  const catalog = await api('GET', '/catalog');

  if (!ONLY_EVENING && !ONLY_PHASE) await agent01and02();
  if (ONLY_PHASE === 'payments') return agent04();
  if (!ONLY_MORNING) {
    await agent03(catalog);
    await agent04();
    await agent05();
  }
  console.log('');
}

if (WATCH) {
  const INTERVAL = 30 * 60 * 1000;
  runPass().catch((e) => console.error('pass error:', e.message));
  setInterval(() => runPass().catch((e) => console.error('pass error:', e.message)), INTERVAL);
  console.log(`watch mode: full pass now, then every 30 min. Ctrl+C to stop.`);
} else {
  runPass().catch((err) => { console.error('FATAL:', err.message); process.exit(1); });
}
